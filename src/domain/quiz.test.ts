import { describe, expect, it } from 'vitest';
import { blankFromExample } from './quiz';

describe('내 예문으로 빈칸 만들기', () => {
  it.each([
    ['He had to abandon the project.', 'abandon', 'abandon'],
    ['They negotiated a new contract.', 'negotiate', 'negotiated'],
    ['She is planning a trip.', 'plan', 'planning'],
    ['He relies on it.', 'rely', 'relies'],
    ['I looked forward to it.', 'look forward to', 'looked forward to'],
  ])('%s', (ex, word, answer) => expect(blankFromExample(ex, word)?.answer).toBe(answer));
  it('다른 단어의 일부는 고르지 않는다', () => expect(blankFromExample('A planet is big.', 'plan')).toBeUndefined());
});
