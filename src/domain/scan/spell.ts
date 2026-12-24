// 읽은 영어 단어가 실제로 있는 단어인지 확인하고, 없으면 비슷한 단어를 제안한다. 스스로 바꾸지는 않는다.

export class WordList {
  private readonly rank = new Map<string, number>();
  /** words: 흔한 단어부터 */
  constructor(words: Iterable<string>) {
    let i = 0;
    for (const w of words) if (!this.rank.has(w)) this.rank.set(w, i++);
  }

  has(word: string): boolean {
    const w = word.toLowerCase().replace(/’/g, "'");
    return this.rank.has(w) || (/^[a-z]+-[a-z-]+$/.test(w) && w.split('-').every((p) => this.rank.has(p)));
  }

  /** 여러 낱말 표현이면 낱말마다 */
  hasAll(text: string): boolean {
    const parts = text.trim().split(/\s+/).filter(Boolean);
    return parts.length > 0 && parts.every((p) => this.has(p));
  }

  /** 글자 하나만 다른 단어. 모양이 비슷한 글자를 바꾼 것을 먼저, 그다음 흔한 단어 먼저 */
  suggest(text: string, max = 3): string[] {
    const parts = text.trim().split(/\s+/);
    const bad = parts.findIndex((p) => !this.has(p));
    if (bad < 0) return [];
    return this.near(parts[bad]!).slice(0, max).map((s) => parts.map((p, k) => (k === bad ? s : p)).join(' '));
  }

  /** 글자 하나(또는 헷갈리는 모양)만 다른 실제 단어들 */
  near(word: string): string[] {
    const w = word.toLowerCase();
    const found = new Map<string, number>();
    const add = (c: string, bonus: number) => {
      const r = this.rank.get(c);
      if (r !== undefined && c !== w) found.set(c, Math.min(found.get(c) ?? Infinity, r - bonus));
    };
    for (const [a, b] of LOOKALIKE) {
      for (let i = w.indexOf(a); i >= 0; i = w.indexOf(a, i + 1)) add(w.slice(0, i) + b + w.slice(i + a.length), 1e6);
    }
    for (let i = 0; i <= w.length; i++) {
      if (i < w.length) add(w.slice(0, i) + w.slice(i + 1), 0);
      for (const c of 'abcdefghijklmnopqrstuvwxyz') {
        add(w.slice(0, i) + c + w.slice(i), 0);
        if (i < w.length) add(w.slice(0, i) + c + w.slice(i + 1), 0);
      }
    }
    return [...found].sort((a, b) => a[1] - b[1]).map(([s]) => s);
  }
}

/** 사진에서 서로 헷갈리는 모양 (읽은 것 → 실제) */
const LOOKALIKE: [string, string][] = [
  ['rn', 'm'], ['m', 'rn'], ['l', 'i'], ['i', 'l'], ['1', 'l'], ['0', 'o'], ['c', 'e'], ['e', 'c'], ['a', 'o'], ['o', 'a'],
  ['u', 'n'], ['n', 'u'], ['h', 'b'], ['b', 'h'], ['cl', 'd'], ['d', 'cl'], ['vv', 'w'], ['f', 't'], ['t', 'f'], ['q', 'g'], ['g', 'q'], ['5', 's'], ['v', 'y'], ['y', 'v'],
];
