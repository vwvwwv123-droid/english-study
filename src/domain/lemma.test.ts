import { describe, expect, it } from 'vitest';
import { buildLemmaIndex, findLexemes, normalizeWord } from './lemma';
import type { Form, Lexeme } from './types';

const lexemes: Lexeme[] = [
  { id: 'go.v', lemma: 'go', pos: 'v', level: 'A1', tags: [] },
  { id: 'ship.v', lemma: 'ship', pos: 'v', level: 'B1', tags: ['toeic'] },
  { id: 'ship.n', lemma: 'ship', pos: 'n', level: 'A2', tags: [] },
];
const forms: Form[] = [
  { form: 'went', lexemeId: 'go.v' },
  { form: 'gone', lexemeId: 'go.v' },
  { form: 'shipped', lexemeId: 'ship.v' },
];
const index = buildLemmaIndex(lexemes, forms);

describe('기본형 찾기', () => {
  it('went → go', () => {
    expect(findLexemes('went', index)).toEqual(['go.v']);
  });
  it('대문자·문장부호가 붙어도 찾는다', () => {
    expect(normalizeWord('Shipped.')).toBe('shipped');
    expect(findLexemes('Shipped.', index)).toEqual(['ship.v']);
  });
  it('기본형 자체도 찾고, 품사가 둘이면 둘 다 돌려준다', () => {
    expect(findLexemes('ship', index)).toEqual(['ship.v', 'ship.n']);
  });
  it('사전에 없으면 빈 배열', () => {
    expect(findLexemes('xylophone', index)).toEqual([]);
    expect(findLexemes('...', index)).toEqual([]);
  });
});
