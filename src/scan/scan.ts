// 사진 한 장 → 단어 카드. 엔진(읽기)과 규칙(묶기·확인)을 잇는다.
import { textOf } from '../domain/scan/ctc';
import { crossCheck, toEntries } from '../domain/scan/layout';
import type { WordList } from '../domain/scan/spell';
import type { OcrEngine, Picture, ReadOptions, ScanResult } from '../domain/scan/types';

export async function scanPicture(engine: OcrEngine, words: WordList, pic: Picture, opts: ReadOptions): Promise<ScanResult & { turned: 0 | 1 | 2 | 3; enhanced: Picture }> {
  const { lines, turned, enhanced } = await engine.read(pic, opts);
  const result = toEntries(lines, words);
  const second = await engine.readEnglish(enhanced, result.entries.map((e) => e.en.boxes[0]!));
  result.entries.forEach((e, i) => { e.en = crossCheck(e.en, textOf(second[i]!), words); });
  return { ...result, turned, enhanced };
}
