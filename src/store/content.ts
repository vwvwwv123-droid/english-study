// 콘텐츠 불러오기. public/content/*.json을 받는다. 서비스워커가 캐시해 두므로 오프라인에서도 된다 (N1).
import type { DictionarySource } from '../domain/content';
import { Dictionary } from '../domain/dictionary';
import type { Passage } from '../domain/types';

export type PassageMeta = Omit<Passage, 'sentences'>;

const base = './content/';
let dictPromise: Promise<Dictionary> | undefined;
let listPromise: Promise<PassageMeta[]> | undefined;
const passages = new Map<string, Promise<Passage>>();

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
