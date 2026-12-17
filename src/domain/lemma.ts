import type { Form, Lexeme } from './types';

/** 사전 색인: 모양(소문자) → 단어 id 목록 */
export type LemmaIndex = Map<string, string[]>;

/** 단어 목록과 변형 목록으로 색인을 만든다. 기본형 자체(go)도 색인에 넣는다. */
export function buildLemmaIndex(lexemes: Lexeme[], forms: Form[]): LemmaIndex {
  const index: LemmaIndex = new Map();
  const add = (key: string, id: string) => {
    const k = key.toLowerCase();
    const list = index.get(k) ?? [];
    if (!list.includes(id)) list.push(id);
    index.set(k, list);
  };
  for (const lx of lexemes) add(lx.lemma, lx.id);
  for (const f of forms) add(f.form, f.lexemeId);
  return index;
}

/** 글자에서 앞뒤 문장부호를 떼고 소문자로 (예: "Shipped." → "shipped") */
export function normalizeWord(raw: string): string {
  return raw.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');
}

/** 글에 나온 모양으로 단어 id 후보를 찾는다 (예: "went" → ["go.v"]). 없으면 빈 배열. */
export function findLexemes(raw: string, index: LemmaIndex): string[] {
  const w = normalizeWord(raw);
  if (!w) return [];
  return index.get(w) ?? [];
}
