// 글자 인식은 몇 초 걸리므로 화면과 따로 도는 곳(웹 워커)에서 한다. 화면이 멈추지 않는다.
import * as ort from 'onnxruntime-web/wasm';
import { WordList } from '../domain/scan/spell';
import type { OcrEngine, Picture } from '../domain/scan/types';
import type { FromWorker, ToWorker } from './client';
import { paddleEngine } from './paddle-engine';
import { scanPicture } from './scan';

/** 모델을 바꾸면 이름을 올린다 → 옛 파일은 지우고 새로 받는다 */
const CACHE = 'english-study-ocr-v1';
/** [파일, 대략 크기(MB)]. 진행 막대용 */
const FILES = [['runtime.wasm', 14.5], ['detect.onnx', 4.8], ['korean.onnx', 13.4], ['english.onnx', 7.8], ['korean.json', 0.1], ['english.json', 0.1], ['words.txt', 0.7]] as const;

const post = (m: FromWorker, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);
let ready: Promise<{ engine: OcrEngine; words: WordList }> | undefined;

/** 한 번 받은 파일은 기기에 남겨 두고 인터넷 없이 쓴다 (N1) */
async function getFile(base: string, name: string, cache: Cache | undefined): Promise<ArrayBuffer> {
  const url = base + name;
  const saved = await cache?.match(url);
  if (saved) return saved.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`인식 파일을 받지 못했어요 (${name}, ${res.status})`);
  const body = await res.arrayBuffer();
  await cache?.put(url, new Response(body.slice(0))).catch(() => undefined); // 저장 공간이 모자라도 이번에는 쓴다
  return body;
}

async function load(base: string): Promise<{ engine: OcrEngine; words: WordList }> {
  const cache = 'caches' in self ? await caches.open(CACHE).catch(() => undefined) : undefined;
  if (cache) for (const k of await caches.keys()) if (k.startsWith('english-study-ocr-') && k !== CACHE) await caches.delete(k);
  const total = FILES.reduce((n, [, mb]) => n + mb, 0);
  let got = 0;
  const buf = new Map<string, ArrayBuffer>();
  await Promise.all(FILES.map(async ([name, mb]) => {
    buf.set(name, await getFile(base, name, cache));
    got += mb;
    post({ type: 'progress', step: 'load', done: got, total });
  }));
  const text = (n: string) => new TextDecoder().decode(buf.get(n));
  ort.env.wasm.wasmBinary = buf.get('runtime.wasm')!;
  ort.env.wasm.numThreads = 1; // 여러 갈래로 돌리려면 서버 설정이 필요한데 GitHub Pages는 못 한다
  ort.env.logLevel = 'error';
  const open = (n: string) => ort.InferenceSession.create(new Uint8Array(buf.get(n)!), { executionProviders: ['wasm'] });
  const engine = paddleEngine({
    detect: await open('detect.onnx'),
    korean: await open('korean.onnx'),
    english: await open('english.onnx'),
    koreanChars: JSON.parse(text('korean.json')) as string[],
    englishChars: JSON.parse(text('english.json')) as string[],
    tensor: (data, dims) => new ort.Tensor('float32', data, dims),
  });
  return { engine, words: new WordList(text('words.txt').split('\n')) };
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    ready ??= load(m.base);
    const { engine, words } = await ready;
    post({ type: 'progress', step: 'read', done: 0, total: 1 });
    const pic: Picture = { data: new Uint8ClampedArray(m.data), width: m.width, height: m.height };
    const result = await scanPicture(engine, words, pic, { findTurn: m.findTurn, onProgress: (done, total) => post({ type: 'progress', step: 'read', done, total }) });
    post({ type: 'done', result }, [result.enhanced.data.buffer as ArrayBuffer]);
  } catch (err) {
    ready = undefined;
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
