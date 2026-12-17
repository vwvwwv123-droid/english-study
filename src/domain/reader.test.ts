import { describe, expect, it } from 'vitest';
import { segmentSentence } from './reader';

describe('문장 나누기', () => {
  it('단어와 사이 글자를 나누고, 짝지어진 자리에 뜻을 붙인다', () => {
    const segs = segmentSentence({
      no: 1, text: 'We shipped it.', ko: '', tokens: [{ start: 3, end: 10, senseId: 'ship.v.1' }],
    });
    expect(segs.map((s) => s.text)).toEqual(['We', ' ', 'shipped', ' ', 'it', '.']);
    expect(segs.filter((s) => s.isWord).map((s) => s.senseId)).toEqual([undefined, 'ship.v.1', undefined]);
  });
  it('조각을 이으면 원래 문장이 된다', () => {
    const text = "Dear Ms. Park, it's a well-known store (since 2010).";
    expect(segmentSentence({ no: 1, text, ko: '', tokens: [] }).map((s) => s.text).join('')).toBe(text);
  });
  it('여러 단어짜리 자리는 한 조각', () => {
    const text = 'Book in advance please.';
    const segs = segmentSentence({ no: 1, text, ko: '', tokens: [{ start: 5, end: 15, senseId: 'x' }] });
    expect(segs.filter((s) => s.isWord).map((s) => s.text)).toEqual(['Book', 'in advance', 'please']);
    expect(segs.map((s) => s.text).join('')).toBe(text);
  });
});
