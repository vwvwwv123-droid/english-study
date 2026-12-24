// 읽은 줄들을 단어장 모양(단어 · 뜻 · 예문 · 예문 해석)으로 묶는다.
// 글자의 종류(영어/한글)와 자리(같은 줄 오른쪽, 바로 아래, 단이 나뉜 책)만 보고 정하는 규칙이다.
import { blankFromExample } from '../quiz';
import { isLetter, meanConf, minConf, textOf } from './ctc';
import { median } from './detect';
import { partOf } from './image';
import type { WordList } from './spell';
import type { Field, FieldName, LineBox, ReadChar, ReadLine, ScanEntry, ScanResult } from './types';

/** 이보다 자신 없는 글자가 있으면 "확인 필요" */
export const SURE = 0.8;
/** 이보다 작은 글자(px)는 모델이 자신 있게 틀리기도 해서 더 엄하게 본다 */
export const TINY = 26;
const SURE_TINY = 0.95;
/** 이보다 자신 없으면 글자 대신 [?] */
const UNREADABLE = 0.3;
export const UNKNOWN = '[?]';

const HANGUL = /[가-힣]/;
const POS = '(?:n|v|vt|vi|a|ad|adj|adv|prep|conj|pron|phr|int)';
const POS_ONLY = new RegExp(`^[([]?${POS}[.)\\]]+\\s*`, 'i');
const POS_END = new RegExp(`\\s+[([]?${POS}[.)\\]]+$`, 'i');

/** 줄 하나 또는 줄의 일부 (단어와 뜻이 한 줄에 붙어 있으면 둘로 나눈다) */
export interface Segment {
  chars: ReadChar[];
  box: LineBox;
  highlighted: boolean;
  lang: 'en' | 'ko';
  // 기울기를 편 좌표
  left: number;
  right: number;
  y: number;
  h: number;
  /** 이 높이에서 줄이 기운 정도 (비스듬히 찍으면 높이마다 다르다) */
  slope: number;
}

export function toSegments(lines: ReadLine[], words?: WordList): Segment[] {
  const lean = median(lines.filter((l) => l.box.w > 3 * l.box.h).map((l) => l.box.angle));
  const cos = Math.cos(lean), sin = Math.sin(lean);
  const slopeAt = slopeByHeight(lines.map((l) => l.box).filter((b) => b.w > 2 * b.h)
    .map((b) => ({ y: -b.cx * sin + b.cy * cos, slope: Math.tan(b.angle - lean), weight: b.w })));
  const out: Segment[] = [];
  const push = (l: ReadLine, chars: ReadChar[], from: number, to: number, lang: 'en' | 'ko') => {
    const trimmed = trim(chars);
    if (!trimmed.some((c) => isLetter(c.ch))) return;
    // 번호나 발음기호를 뗐으면 자리도 남은 글자만큼 좁힌다 (다시 읽을 때 뗀 글자가 또 들어가지 않게)
    const first = trimmed[0]!, last = trimmed[trimmed.length - 1]!;
    const half = trimmed.length > 1 ? (0.75 * (last.at - first.at)) / (trimmed.length - 1) : 0.05;
    const a = first === l.chars[0] ? from : Math.max(from, first.at - half);
    const b = last === l.chars[l.chars.length - 1] ? to : Math.min(to, last.at + half);
    const box = partOf(l.box, a, b);
    const x = box.cx * cos + box.cy * sin, y = -box.cx * sin + box.cy * cos;
    out.push({ chars: trimmed, box, highlighted: l.highlighted, lang, left: x - box.w / 2, right: x + box.w / 2, y, h: box.h, slope: slopeAt(y) });
  };
  for (const l of lines) {
    const chars = stripPronunciation(stripNumber(l.chars));
    const text = textOf(chars);
    const ko = text.search(HANGUL);
    if (ko < 0) {
      if (/[A-Za-z]/.test(text)) push(l, words ? dropJunkTail(chars, words) : chars, 0, 1, 'en');
      continue;
    }
    // "abandon v. 버리다" → abandon / v. 버리다
    const head = /^[A-Za-z]/.test(text) && !POS_ONLY.test(text) ? headEnd(text, ko) : 0;
    if (head > 0) {
      const cut = (chars[head - 1]!.at + (chars[head]?.at ?? 1)) / 2;
      push(l, chars.slice(0, head), 0, cut, 'en');
      push(l, chars.slice(head), cut, 1, 'ko');
    } else push(l, chars, 0, 1, 'ko');
  }
  return out;
}

/** 줄 하나의 기울기는 오차가 커서, 전체 줄에 맞는 "높이 → 기울기" 직선을 구해 쓴다 */
function slopeByHeight(pts: { y: number; slope: number; weight: number }[]): (y: number) => number {
  const fit = (list: typeof pts) => {
    const w = list.reduce((n, p) => n + p.weight, 0) || 1;
    const my = list.reduce((n, p) => n + p.y * p.weight, 0) / w, ms = list.reduce((n, p) => n + p.slope * p.weight, 0) / w;
    const vy = list.reduce((n, p) => n + p.weight * (p.y - my) ** 2, 0);
    const k = list.length < 4 || vy === 0 ? 0 : list.reduce((n, p) => n + p.weight * (p.y - my) * (p.slope - ms), 0) / vy;
    return (y: number) => ms + k * (y - my);
  };
  const first = fit(pts);
  const kept = pts.filter((p) => Math.abs(p.slope - first(p.y)) < 0.06); // 튀는 줄은 빼고 한 번 더
  return kept.length >= 2 ? fit(kept) : first;
}

/** 한글 앞에 붙은 영어 가운데 품사 표시·물결표 앞까지 */
function headEnd(text: string, ko: number): number {
  const before = text.slice(0, ko).replace(/[\s~～(<[:=-]+$/, '');
  const cut = before.replace(POS_END, '');
  return cut.length;
}

function trim(chars: ReadChar[]): ReadChar[] {
  let a = 0, b = chars.length;
  while (a < b && /[\s|·•:;,\-–—]/.test(chars[a]!.ch)) a++;
  while (b > a && /[\s|·•:;,\-–—]/.test(chars[b - 1]!.ch)) b--;
  return chars.slice(a, b);
}

/** 앞에 붙은 번호·체크 칸 떼기: "01 abandon" → "abandon" */
function stripNumber(chars: ReadChar[]): ReadChar[] {
  const m = textOf(chars).match(/^(?:[□☐✓√■▶●○★☆※*]\s*)*(?:\d{1,4}\s*[.):]?\s*)?(?=[A-Za-z~～(가-힣])/);
  return m && [...m[0]].length > 0 ? chars.slice([...m[0]].length) : chars;
}

/** 발음기호 떼기: "abandon [əbǽndən]" → "abandon". 모델이 발음기호를 정확히 못 읽으므로 저장하지 않는다 */
function stripPronunciation(chars: ReadChar[]): ReadChar[] {
  const out: ReadChar[] = [];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!.ch;
    if (c === '[' || c === '/') {
      const end = chars.findIndex((x, k) => k > i && (c === '[' ? /[\])]/.test(x.ch) : x.ch === '/'));
      const inside = textOf(chars.slice(i + 1, end < 0 ? undefined : end));
      if (!HANGUL.test(inside) && inside.length > 1 && (c === '[' || end > 0)) {
        if (end < 0) break;
        i = end;
        continue;
      }
    }
    out.push(chars[i]!);
  }
  return out;
}

/** 흐린 사진에서 괄호를 놓친 발음기호: 앞은 아는 단어인데 뒤가 모르는 글자면 뒤를 뗀다 ("candidate lkendideit]") */
function dropJunkTail(chars: ReadChar[], words: WordList): ReadChar[] {
  const parts = textOf(chars).split(' ');
  if (parts.length < 2 || parts.length > 5) return chars;
  const known = parts.findIndex((p) => !words.has(p));
  if (known < 1 || POS_ONLY.test(parts[known]!)) return chars;
  const tail = parts.slice(known);
  if (/\d/.test(tail.join('')) || /[.?!]$/.test(tail[tail.length - 1]!) || (tail.some((p) => words.has(p) && p.length > 2))) return chars;
  return chars.slice(0, [...parts.slice(0, known).join(' ')].length);
}

const wordCount = (t: string) => t.split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length;

function looksLikeWord(s: Segment): boolean {
  const t = textOf(s.chars).replace(POS_END, '');
  if (s.lang !== 'en' || wordCount(t) > 4 || /[.?!]$/.test(t) || /\d/.test(t) || POS_ONLY.test(t + '.')) return false;
  if (wordCount(t) >= 3 && /^(?:[A-Z][a-z]|I |A )/.test(t)) return false; // 대문자로 시작하는 서너 낱말은 줄이 바뀐 예문
  return /^[A-Za-z(]/.test(t) && t.replace(/[^A-Za-z]/g, '').length >= 2;
}

/** 단어 후보를 고르고, 나머지 줄을 가장 가까운 단어에 붙인다 */
export function toEntries(lines: ReadLine[], words: WordList): ScanResult {
  const segs = toSegments(lines, words);
  /** b가 a보다 얼마나 아래인가. 두 줄의 기울기를 따라가며 잰다 */
  const below = (a: Segment, b: Segment) => b.y - a.y - ((a.slope + b.slope) / 2) * ((b.left + b.right) / 2 - (a.left + a.right) / 2);
  const sameRow = (a: Segment, b: Segment) => Math.abs(below(a, b)) < 0.6 * Math.max(a.h, b.h);
  const maybe = segs.filter(looksLikeWord);
  // 후보와 같은 줄 왼쪽에 다른 단어가 있고 그 사이에 한글이 없으면 발음·동의어 칸이다
  let heads = maybe.filter((s) => !maybe.some((o) => o !== s && sameRow(o, s) && o.right <= s.left + s.h
    && !segs.some((k) => k.lang === 'ko' && sameRow(k, s) && k.left > o.left && k.left < s.left)
    && s.left - o.right < 6 * s.h));
  // 바로 위 줄이 끝나지 않은 예문이면 그 이어짐이다
  heads = heads.filter((s) => !segs.some((o) => o !== s && o.lang === 'en' && !heads.includes(o) && !/[.?!]["”']?$/.test(textOf(o.chars))
    && wordCount(textOf(o.chars)) >= 3 && s.y - o.y > 0.5 * s.h && s.y - o.y < 2 * s.h && Math.abs(o.left - s.left) < 2 * s.h));

  const cols = columns(heads);
  const colOf = (s: Segment) => {
    let c = 0;
    cols.forEach((col, i) => { if (s.left >= leftAt(col, s.y) - 1.5 * s.h) c = i; });
    return c;
  };
  const headCol = new Map(cols.flatMap((col, i) => col.map((k) => [k, i] as const)));
  const owner = new Map<Segment, Segment[]>(heads.map((s) => [s, []]));
  const lost: Segment[] = [];
  for (const s of segs) {
    if (owner.has(s)) continue;
    const mine = heads.filter((k) => headCol.get(k) === colOf(s) && below(k, s) > -0.7 * Math.max(s.h, k.h)).sort((a, b) => below(a, s) - below(b, s))[0];
    if (mine) owner.get(mine)!.push(s); else lost.push(s);
  }

  const entries: ScanEntry[] = [];
  const order = [...heads].sort((a, b) => headCol.get(a)! - headCol.get(b)! || a.y - b.y);
  for (const head of order) {
    const parts: Record<Exclude<FieldName, 'en'>, Segment[]> = { ko: [], example: [], exampleKo: [] };
    const rest = owner.get(head)!.sort((a, b) => (sameRow(a, b) ? a.left - b.left : a.y - b.y));
    let above = head;
    for (const s of rest) {
      // 너무 떨어진 줄은 다른 단어의 것이다 (그 단어를 못 읽었을 때 엉뚱한 뜻이 붙지 않게)
      if (!sameRow(above, s) && below(above, s) > 2.6 * Math.max(above.h, s.h)) { lost.push(s); continue; }
      above = s;
      if (s.lang === 'ko') {
        if (parts.example.length === 0) parts.ko.push(s);
        else parts.exampleKo.push(s);
      } else if (sameRow(s, head) && wordCount(textOf(s.chars)) <= 2) lost.push(s); // 발음·동의어
      else if (parts.exampleKo.length === 0 && (wordCount(textOf(s.chars)) >= 3 || parts.example.length > 0)) parts.example.push(s);
      else lost.push(s); // 두 번째 예문
    }
    // 뜻도 예문도 없으면 제목·쪽 이름일 가능성이 크다
    if (parts.ko.length === 0 && parts.example.length === 0 && !words.hasAll(textOf(head.chars))) { lost.push(head); continue; }
    entries.push({
      en: enField(head, words),
      ko: meaningField(parts.ko),
      ...exampleFields(field(parts.example, words), field(parts.exampleKo)),
      highlighted: head.highlighted,
    });
  }
  for (const e of entries) e.en = checkWithExample(e.en, e.example.text, words);
  return { rawLines: inReadingOrder(lines), entries, unused: lost.map((s) => textOf(s.chars)) };
}

/** 단어들의 왼쪽 끝을 모아 단(세로 줄)을 나눈다. 각 단은 위에서 아래 순서 */
function columns(heads: Segment[]): Segment[][] {
  const gap = 6 * median(heads.map((s) => s.h));
  const cols: Segment[][] = [];
  let last = -Infinity;
  for (const s of [...heads].sort((a, b) => a.left - b.left)) {
    if (s.left - last > gap) cols.push([]);
    cols[cols.length - 1]!.push(s);
    last = s.left;
  }
  return cols.map((c) => c.sort((a, b) => a.y - b.y));
}

/** 그 높이에서 단의 왼쪽 끝. 비스듬한 사진은 아래로 갈수록 밀리므로 가까운 단어들 사이를 잇는다 */
function leftAt(col: Segment[], y: number): number {
  const i = col.findIndex((s) => s.y >= y);
  if (i === 0) return col[0]!.left;
  if (i < 0) return col[col.length - 1]!.left;
  const a = col[i - 1]!, b = col[i]!;
  return a.left + ((b.left - a.left) * (y - a.y)) / Math.max(1, b.y - a.y);
}

/** 뜻 칸. 비었으면 확인을 받는다. 품사 표시는 "v. 버리다" 꼴로 맞춘다 */
function meaningField(segs: Segment[]): Field {
  const f = field(segs);
  const m = f.text.match(POS_ONLY);
  const text = m && /\.\s*$/.test(m[0]) ? `${m[0].trim().toLowerCase()} ${f.text.slice(m[0].length)}` : f.text;
  return { ...f, text, uncertain: f.uncertain || text === '' };
}

/** 문장이 끝맺지 않았으면 뒤가 잘렸을 수 있다 (빛 반사로 줄 일부가 안 보일 때) */
function exampleFields(example: Field, exampleKo: Field): { example: Field; exampleKo: Field } {
  const ended = /[.?!]["”')]*$/;
  const cut = example.text !== '' && !ended.test(example.text);
  const koCut = exampleKo.text !== '' && !cut && !ended.test(exampleKo.text);
  return { example: { ...example, uncertain: example.uncertain || cut }, exampleKo: { ...exampleKo, uncertain: exampleKo.uncertain || koCut } };
}

/** 읽은 글자들 → 칸 하나 */
export function field(segs: Segment[], words?: WordList): Field {
  const chars = segs.flatMap((s, i) => (i === 0 ? s.chars : [{ ch: ' ', conf: 1, at: 0 }, ...s.chars]));
  const raw = shown(chars);
  const bad = words ? raw.split(/\s+/).some((w) => { const t = w.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, ''); return /^[a-z]/.test(t) && !words.has(t); }) : false;
  return {
    raw,
    text: raw,
    confidence: meanConf(chars),
    uncertain: chars.length > 0 && (minConf(chars) < (Math.min(...segs.map((s) => s.h)) < TINY ? SURE_TINY : SURE) || bad),
    candidates: alternatives(chars),
    boxes: segs.map((s) => s.box),
  };
}

function enField(head: Segment, words: WordList): Field {
  const clean = { ...head, chars: head.chars.slice(0, [...textOf(head.chars).replace(POS_END, '')].length) };
  return checkSpelling(field([clean]), words);
}

/** 사전에 없는 단어면 "확인 필요"로 표시하고 비슷한 단어를 후보에 넣는다 */
export function checkSpelling(f: Field, words: WordList): Field {
  if (!f.text || words.hasAll(f.text)) return f;
  const more = words.suggest(f.text);
  return { ...f, uncertain: true, candidates: [...new Set([...f.candidates.filter((c) => words.hasAll(c)), ...more, ...f.candidates])].slice(0, 4) };
}

/** 실제 단어로 잘못 읽은 것 잡기: 예문에 이 단어는 없고 한 글자 다른 단어가 있으면 그쪽일 수 있다 (modem ↔ modern) */
export function checkWithExample(f: Field, example: string, words: WordList): Field {
  if (!example || !f.text || /\s/.test(f.text) || blankFromExample(example, f.text)) return f;
  const near = new Set(words.near(f.text));
  const hit = (example.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => w.length > 2 && near.has(w));
  return hit.length ? { ...f, uncertain: true, candidates: [...new Set([...hit, ...f.candidates])].slice(0, 4) } : f;
}

/** 읽은 줄을 위에서 아래, 왼쪽에서 오른쪽 순서로 */
function inReadingOrder(lines: ReadLine[]): string[] {
  const lean = median(lines.filter((l) => l.box.w > 3 * l.box.h).map((l) => l.box.angle));
  const cos = Math.cos(lean), sin = Math.sin(lean);
  const at = lines.map((l) => ({ text: textOf(l.chars), h: l.box.h, x: l.box.cx * cos + l.box.cy * sin, y: -l.box.cx * sin + l.box.cy * cos })).sort((a, b) => a.y - b.y);
  const rows: (typeof at)[] = [];
  for (const l of at) {
    const row = rows[rows.length - 1];
    if (row && l.y - row[0]!.y < 0.5 * Math.min(row[0]!.h, l.h)) row.push(l); else rows.push([l]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x).map((l) => l.text));
}

/** 단어 칸을 영어 전용 모델로 다시 읽은 결과와 맞춰 본다 */
export function crossCheck(f: Field, second: string, words: WordList): Field {
  const other = second.trim().replace(POS_END, '');
  if (!other || same(other, f.raw)) return f;
  const known = words.hasAll(f.raw), otherKnown = words.hasAll(other);
  // 한쪽만 실제 단어면 그쪽을 보여 주되, 읽은 그대로(raw)는 남기고 확인을 받는다
  const text = !known && otherKnown ? other : f.text;
  return { ...f, text, uncertain: true, candidates: [...new Set([other, f.raw, ...f.candidates])].filter((c) => c !== text).slice(0, 4) };
}

const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z]/g, '') === b.toLowerCase().replace(/[^a-z]/g, '');

/** 못 읽은 글자는 지어내지 않고 [?]로 */
function shown(chars: ReadChar[]): string {
  return chars.map((c) => (isLetter(c.ch) && c.conf < UNREADABLE ? UNKNOWN : c.ch)).join('')
    .replace(/(\[\?\])+/g, UNKNOWN).replace(/,(?=[^\s\d])/g, ', ').replace(/\s+/g, ' ').trim();
}

/** 자신 없는 글자를 두 번째 글자로 바꾼 것들 */
function alternatives(chars: ReadChar[]): string[] {
  const weak = chars.map((c, i) => ({ c, i })).filter(({ c }) => isLetter(c.ch) && c.conf < SURE && c.alt).sort((a, b) => a.c.conf - b.c.conf).slice(0, 3);
  const base = shown(chars);
  return [...new Set(weak.map(({ c, i }) => shown(chars.map((x, k) => (k === i ? { ...x, ch: c.alt!, conf: 1 } : x)))))].filter((t) => t && t !== base);
}
