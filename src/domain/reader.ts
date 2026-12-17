import type { Sentence } from './types';

/** 문장을 화면에 그릴 조각으로 나눈다. 단어 조각은 누를 수 있고, 뜻이 짝지어진 자리면 senseId가 붙는다. */
export interface Segment {
  text: string;
  start: number;
  end: number;
  isWord: boolean;
  senseId?: string;
}

const WORD = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;

export function segmentSentence(s: Sentence): Segment[] {
  const byStart = new Map(s.tokens.map((t) => [t.start, t]));
  const out: Segment[] = [];
  let pos = 0;
  for (const m of s.text.matchAll(WORD)) {
    const start = m.index;
    if (start < pos) continue; // 앞의 여러 단어짜리 자리(예: "in advance") 안에 들어간 단어
    if (start > pos) out.push({ text: s.text.slice(pos, start), start: pos, end: start, isWord: false });
    const tok = byStart.get(start);
    const end = tok ? Math.max(tok.end, start + m[0].length) : start + m[0].length;
    out.push({ text: s.text.slice(start, end), start, end, isWord: true, ...(tok ? { senseId: tok.senseId } : {}) });
    pos = end;
  }
  if (pos < s.text.length) out.push({ text: s.text.slice(pos), start: pos, end: s.text.length, isWord: false });
  return out;
}
