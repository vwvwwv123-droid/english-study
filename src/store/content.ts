// 콘텐츠 불러오기. public/content/*.json을 받는다. 서비스워커가 캐시해 두므로 오프라인에서도 된다 (N1).
import type { DictionarySource, GrammarSource, Part5Source } from '../domain/content';
import { Dictionary } from '../domain/dictionary';
import type { ExamPoint, Lesson, Passage, Question } from '../domain/types';

export type PassageMeta = Omit<Passage, 'sentences'>;

const base = './content/';
let dictPromise: Promise<Dictionary> | undefined;
let listPromise: Promise<PassageMeta[]> | undefined;
const passages = new Map<string, Promise<Passage>>();
let part5Promise: Promise<Part5Bank> | undefined;

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(base + path);
  if (!res.ok) throw new Error(`콘텐츠를 못 받음: ${path} (${res.status})`);
  return (await res.json()) as T;
}

export function loadDictionary(): Promise<Dictionary> {
  dictPromise ??= getJson<DictionarySource & { version: number }>('dictionary.json').then((d) => new Dictionary(d));
  return dictPromise;
}

export function loadPassageList(): Promise<PassageMeta[]> {
  listPromise ??= getJson<{ passages: PassageMeta[] }>('passages.json').then((d) => d.passages);
  return listPromise;
}

export function loadPassage(id: string): Promise<Passage> {
  let p = passages.get(id);
  if (!p) {
    p = getJson<Passage>(`passages/${encodeURIComponent(id)}.json`);
    passages.set(id, p);
  }
  return p;
}

/** Part 5 문제 은행: 품사 자리 문제 + 문법 강의 문제를 합친 것 */
export interface Part5Bank {
  examPoints: ExamPoint[];
  lessons: Lesson[];
  questions: Question[];
}

export function loadPart5(): Promise<Part5Bank> {
  part5Promise ??= Promise.all([getJson<Part5Source>('part5.json'), getJson<GrammarSource>('grammar.json')])
    .then(([p, g]) => ({ examPoints: p.examPoints, lessons: g.lessons, questions: [...p.questions, ...g.questions] }));
  return part5Promise;
}
