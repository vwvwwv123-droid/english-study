import { describe, expect, it } from 'vitest';
import { Dictionary } from './dictionary';
import { customWord, displayOf, isCustomSaved, isSaved, newestFirst, wordFromSense } from './wordbook';

const dict = new Dictionary({
  lexemes: [
    { id: 'order.n', lemma: 'order', pos: 'n', level: 'A2', tags: [] },
    { id: 'order.v', lemma: 'order', pos: 'v', level: 'A2', tags: [] },
    { id: 'go.v', lemma: 'go', pos: 'v', level: 'A1', tags: [] },
  ],
  forms: [{ form: 'went', lexemeId: 'go.v' }],
  senses: [
    { id: 'order.n.1', lexemeId: 'order.n', ko: '주문' },
    { id: 'order.v.1', lexemeId: 'order.v', ko: '주문하다' },
    { id: 'go.v.1', lexemeId: 'go.v', ko: '가다' },
  ],
  families: [],
});
const ctx = (id: string, now = '2026-12-18T10:00:00Z') => ({ id, userId: 'local', now });

describe('사전', () => {
  it('went → go의 뜻', () => {
    expect(dict.lookup('Went,').map((r) => r.lexeme.id)).toEqual(['go.v']);
  });
  it('품사가 둘이면 둘 다 (order 명사·동사)', () => {
    expect(dict.lookup('order').map((r) => r.senses[0]?.ko)).toEqual(['주문', '주문하다']);
  });
});

describe('단어장', () => {
  it('읽던 글·문장과 함께 담는다', () => {
    const w = wordFromSense('order.n.1', ctx('a'), { passageId: 'p001', sentenceNo: 2 });
    expect(w).toMatchObject({ senseId: 'order.n.1', sourcePassageId: 'p001', sourceSentenceNo: 2, userId: 'local' });
    expect(isSaved([w], 'order.n.1')).toBe(true);
    expect(isSaved([w], 'order.v.1')).toBe(false);
    expect(displayOf(w, dict)).toEqual({ en: 'order', ko: '주문' });
  });
  it('직접 입력: 영어와 뜻이 있어야 한다', () => {
    expect(customWord('', '뜻', ctx('b'))).toHaveProperty('error');
    expect(customWord('사과', '뜻', ctx('b'))).toHaveProperty('error');
    expect(customWord('look forward to', '', ctx('b'))).toHaveProperty('error');
    const w = customWord(' look forward to ', '~을 기대하다', ctx('b'));
    expect(w).toMatchObject({ customText: 'look forward to', customKo: '~을 기대하다' });
    expect(isCustomSaved([w as never], 'Look Forward To')).toBe(true);
  });
  it('최근에 담은 것부터', () => {
    const a = wordFromSense('go.v.1', ctx('a', '2026-12-18T09:00:00Z'));
    const b = wordFromSense('order.n.1', ctx('b', '2026-12-18T11:00:00Z'));
    expect(newestFirst([a, b]).map((w) => w.id)).toEqual(['b', 'a']);
  });
});
