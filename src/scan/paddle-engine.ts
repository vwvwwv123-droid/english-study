// 기기 안에서 도는 글자 인식 엔진 (PaddleOCR PP-OCRv5 모바일 모델 + ONNX Runtime). 사진은 밖으로 나가지 않는다.
import type { InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { compare, decode, meanConf, minConf } from '../domain/scan/ctc';
import { findBoxes, median } from '../domain/scan/detect';
import { cropLine, enhance, isHighlighted, resize, sharpen, turn } from '../domain/scan/image';
import type { LineBox, OcrEngine, Picture, ReadChar, ReadLine, ReadOptions } from '../domain/scan/types';

export interface PaddleParts {
  detect: InferenceSession;
  korean: InferenceSession;
  english: InferenceSession;
  koreanChars: string[];
  englishChars: string[];
  tensor: (data: Float32Array, dims: number[]) => Tensor;
}

const DETECT_SIDE = 1280;
const LINE_HEIGHT = 48;
/** 이보다 자신 없는 글자가 있으면 다르게 보정해서 한 번 더 읽는다 */
const RETRY_BELOW = 0.9;

export function paddleEngine(m: PaddleParts): OcrEngine {
  async function detect(pic: Picture): Promise<LineBox[]> {
    const k = Math.min(DETECT_SIDE / Math.max(pic.width, pic.height), 2); // 작은 그림은 두 배까지 키운다
    const w = Math.max(32, Math.round((pic.width * k) / 32) * 32), h = Math.max(32, Math.round((pic.height * k) / 32) * 32);
    const input = m.tensor(toInput(resize(pic, w, h), [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]), [1, 3, h, w]);
    const prob = await runOne(m.detect, input);
    return findBoxes(prob.data as Float32Array, w, h, pic.width / w, pic.height / h);
  }

  async function readCrop(session: InferenceSession, chars: string[], crop: Picture): Promise<ReadChar[]> {
    const out = await runOne(session, m.tensor(toInput(crop, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]), [1, 3, crop.height, crop.width]));
    return decode(out.data as Float32Array, out.dims[1]!, out.dims[2]!, chars);
  }
  const korean = (crop: Picture) => readCrop(m.korean, m.koreanChars, crop);

  /** 긴 줄 몇 개를 바로·거꾸로 읽어 보고 더 자신 있는 쪽 */
  async function upsideDown(pic: Picture, boxes: LineBox[]): Promise<boolean> {
    const pick = [...boxes].sort((a, b) => b.w / b.h - a.w / a.h).slice(0, 5);
    let up = 0, down = 0;
    for (const b of pick) {
      const crop = cropLine(pic, b, LINE_HEIGHT);
      up += meanConf(await korean(crop));
      down += meanConf(await korean(turn(crop, 2)));
    }
    return down > up;
  }

  async function readLine(original: Picture, enhanced: Picture, box: LineBox): Promise<ReadLine> {
    let chars = await korean(cropLine(original, box, LINE_HEIGHT));
    if (minConf(chars) < RETRY_BELOW) {
      // 그림자·대비를 보정한 사진에서 조금 넓게 잘라 또렷하게 한 것과 대조한다.
      // 처음부터 보정한 사진으로 읽어 봤더니 오히려 더 틀려서 두 번째 의견으로만 쓴다
      const wide = { ...box, h: box.h * 1.12, w: box.w + box.h * 0.12 };
      chars = compare(chars, await korean(sharpen(cropLine(enhanced, wide, LINE_HEIGHT))));
    }
    return { box, chars, highlighted: isHighlighted(cropLine(original, box, 24, 400)) };
  }

  return {
    async read(input: Picture, opts: ReadOptions) {
      let original = input;
      let enhanced = enhance(original);
      let boxes = await detect(original);
      let turned: 0 | 1 | 2 | 3 = 0;
      if (opts.findTurn && boxes.length > 0) {
        const wide = boxes.filter((b) => Math.max(b.w, b.h) > 2 * Math.min(b.w, b.h));
        if (wide.length > 0 && Math.abs(median(wide.map((b) => Math.abs(b.angle)))) > Math.PI / 4) turned = 1;
        if (turned) { original = turn(original, 1); enhanced = turn(enhanced, 1); boxes = await detect(original); }
        if (await upsideDown(original, boxes)) {
          original = turn(original, 2); enhanced = turn(enhanced, 2);
          boxes = await detect(original);
          turned = turned ? 3 : 2;
        }
      }
      const lines: ReadLine[] = [];
      for (const [i, b] of boxes.entries()) {
        const line = await readLine(original, enhanced, b);
        if (line.chars.length > 0) lines.push(line);
        opts.onProgress?.(i + 1, boxes.length);
      }
      return { lines, turned, enhanced };
    },
    async readEnglish(pic, boxes) {
      const out: ReadChar[][] = [];
      for (const b of boxes) out.push(await readCrop(m.english, m.englishChars, cropLine(pic, b, LINE_HEIGHT)));
      return out;
    },
  };
}

async function runOne(s: InferenceSession, input: Tensor): Promise<Tensor> {
  const out = await s.run({ [s.inputNames[0]!]: input });
  return out[s.outputNames[0]!]!;
}

/** RGBA 그림 → 모델 입력 (파랑·초록·빨강 순서로 한 장씩) */
function toInput(p: Picture, mean: [number, number, number], std: [number, number, number]): Float32Array {
  const n = p.width * p.height, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) out[c * n + i] = (p.data[i * 4 + 2 - c]! / 255 - mean[c]!) / std[c]!;
  }
  return out;
}

