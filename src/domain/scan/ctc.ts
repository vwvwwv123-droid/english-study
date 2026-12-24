// 글자 읽기 모델의 결과(가로 칸마다 글자별 확률)를 글자로 바꾼다. 글자마다 확신도와 두 번째 후보를 남긴다.
import type { ReadChar } from './types';

/** probs: steps×classes. 0번은 "글자 없음", 마지막은 빈칸(띄어쓰기). chars[i]는 i+1번 글자 */
export function decode(probs: Float32Array, steps: number, classes: number, chars: string[]): ReadChar[] {
  const out: ReadChar[] = [];
  const nameOf = (i: number) => (i === 0 ? '' : i - 1 < chars.length ? chars[i - 1]! : ' ');
  let prev = 0;
  for (let t = 0; t < steps; t++) {
    let a = 0, b = 0, pa = -1, pb = -1;
    for (let c = 0; c < classes; c++) {
      const v = probs[t * classes + c]!;
      if (v > pa) { b = a; pb = pa; a = c; pa = v; } else if (v > pb) { b = c; pb = v; }
    }
    if (a !== 0) {
      if (a !== prev) out.push({ ch: nameOf(a), conf: pa, at: (t + 0.5) / steps, ...(b !== 0 && pb > 0.05 ? { alt: nameOf(b) } : {}) });
      else {
        const last = out[out.length - 1]!;
        if (pa > last.conf) { last.conf = pa; last.alt = b !== 0 && pb > 0.05 ? nameOf(b) : undefined; }
      }
    }
    prev = a;
  }
  while (out[0]?.ch === ' ') out.shift();
  while (out[out.length - 1]?.ch === ' ') out.pop();
  return out;
}

export const textOf = (chars: ReadChar[]): string => chars.map((c) => c.ch).join('');

/** 줄 전체의 확신도 */
export function meanConf(chars: ReadChar[]): number {
  return chars.length === 0 ? 0 : chars.reduce((s, c) => s + c.conf, 0) / chars.length;
}

/** 띄어쓰기·문장부호는 틀려도 뜻이 바뀌지 않으므로 확신도를 따질 때 뺀다 */
export const isLetter = (ch: string): boolean => /[\p{L}\p{N}]/u.test(ch);

/** 가장 자신 없는 글자의 확신도 */
export function minConf(chars: ReadChar[]): number {
  return chars.reduce((m, c) => (isLetter(c.ch) ? Math.min(m, c.conf) : m), chars.length ? 1 : 0);
}

/** 두 번 읽은 결과가 다를 때 주는 확신도 */
export const DISAGREE = 0.5;

/** 두 번 읽은 결과 대조. 같은 글자는 더 믿고, 다른 글자는 다른 쪽을 후보로 남기고 확신도를 낮춘다 */
export function compare(a: ReadChar[], b: ReadChar[]): ReadChar[] {
  if (b.length === 0) return a;
  if (a.length === 0) return b;
  const [best, other] = meanConf(b) > meanConf(a) + 0.02 ? [b, a] : [a, b];
  // 글자 수가 달라도 짝을 맞춘다 (편집 거리 표)
  const n = best.length, m = other.length;
  const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (best[i - 1]!.ch === other[j - 1]!.ch ? 0 : 1));
    }
  }
  const out = best.map((c) => ({ ...c }));
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const c = out[i - 1], o = other[j - 1];
    if (c && o && d[i]![j] === d[i - 1]![j - 1]! + (c.ch === o.ch ? 0 : 1)) {
      if (c.ch === o.ch) c.conf = Math.max(c.conf, o.conf);
      else if (isLetter(c.ch) || isLetter(o.ch)) { c.conf = Math.min(c.conf, DISAGREE); c.alt = o.ch; }
      i--; j--;
    } else if (c && d[i]![j] === d[i - 1]![j]! + 1) {
      if (isLetter(c.ch)) c.conf = Math.min(c.conf, DISAGREE); // 한쪽에만 있는 글자
      i--;
    } else {
      // 고른 쪽에서 빠진 글자: 바로 앞 글자를 의심하게 한다
      const near = out[i - 1] ?? out[i];
      if (o && near && isLetter(o.ch)) near.conf = Math.min(near.conf, DISAGREE);
      j--;
    }
  }
  return out;
}
