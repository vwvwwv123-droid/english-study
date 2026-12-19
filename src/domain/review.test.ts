import { describe, expect, it } from 'vitest';
import { blankQuiz, checkBlank, meaningQuiz, pickQuizType } from './quiz';
import { applyRating, cardsToCreate, dueCards, newCard, reviewLogOf } from './review';
import type { Sentence, UserWord } from './types';

const word = (id: string): UserWord => ({ id, userId: 'local', senseId: 'order.v.1', addedAt: '2026-12-18T00:00:00Z' });
const now = new Date(2026, 11, 20, 14, 0);
let n = 0;
const makeId = () => 'c' + ++n;

describe('복습 카드', () => {
  it('카드가 없는 단어에만 카드를 만든다 (M2 때 담은 단어 포함)', () => {
    const existing = newCard(word('a'), 'x', now.toISOString());
    const made = cardsToCreate([word('a'), word('b')], [existing], makeId, now.toISOString());
    expect(made.map((c) => c.userWordId)).toEqual(['b']);
    expect(made[0]).toMatchObject({ kind: 'en-ko', reps: 0, due: now.toISOString() });
  });

  it('때가 된 카드만, 오래 밀린 것부터, 목표량까지', () => {
    const c = (id: string, due: string) => ({ ...newCard(word(id), id, due) });
    const list = [c('late', '2026-12-25T00:00:00Z'), c('b', '2026-12-19T00:00:00Z'), c('a', '2026-12-10T00:00:00Z'), c('c', '2026-12-20T01:00:00Z')];
    expect(dueCards(list, now, 50).map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(dueCards(list, now, 2).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('채점: 알아요면 며칠 뒤, 몰라요면 10분 뒤 + 틀린 횟수', () => {
    const c0 = newCard(word('a'), 'a', now.toISOString());
    const c1 = applyRating(c0, 3, now);
    expect(c1.reps).toBe(1);
    expect(c1.lapses).toBe(0); // 처음 본 카드를 몰라요 해도 "잊은 것"은 아니다
    expect(Date.parse(c1.due)).toBeGreaterThan(now.getTime() + 86_400_000);
    expect(c0.reps).toBe(0); // 원래 카드는 그대로

    const later = new Date(Date.parse(c1.due) + 3600_000);
    const c2 = applyRating(c1, 1, later);
    expect(c2.lapses).toBe(1);
    expect(Date.parse(c2.due) - later.getTime()).toBe(10 * 60_000);
    expect(c2.stability).toBeLessThan(c1.stability);
  });

  it('복습 기록 한 줄', () => {
    const c = newCard(word('a'), 'a', now.toISOString());
    expect(reviewLogOf(c, 3, 'meaning', 1234.6, now, 'r1')).toEqual({
      id: 'r1', userId: 'local', cardId: 'a', rating: 3, quizType: 'meaning', answerMs: 1235, reviewedAt: now.toISOString(),
    });
  });
});

describe('퀴즈', () => {
  const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]!; };

  it('뜻 고르기: 정답 1개 + 겹치지 않는 다른 뜻 3개', () => {
    const q = meaningQuiz('주문하다', ['주문', '주문하다', '배송하다', '배송하다', '매출', '할인'], seq(0.5, 0.1, 0.9, 0.3));
    expect(q.choices).toHaveLength(4);
    expect(q.choices[q.answer]).toBe('주문하다');
    expect(new Set(q.choices).size).toBe(4);
  });

  it('다른 뜻이 적으면 보기도 적다', () => {
    const q = meaningQuiz('가다', ['오다']);
    expect(q.choices.sort()).toEqual(['가다', '오다']);
  });

  const s: Sentence = { no: 1, text: 'Your order was shipped today.', ko: '', tokens: [{ start: 15, end: 22, senseId: 'ship.v.1' }] };
  it('빈칸: 담을 때 문장에서 그 자리를 비운다', () => {
    const q = blankQuiz(s, 'ship.v.1')!;
    expect(q).toEqual({ type: 'blank', before: 'Your order was ', after: ' today.', answer: 'shipped' });
    expect(checkBlank(q, '  Shipped ')).toBe(true);
    expect(checkBlank(q, 'ship')).toBe(false);
    expect(blankQuiz(s, 'order.n.1')).toBeUndefined();
  });

  it('처음엔 뜻 고르기, 그다음 빈칸과 번갈아', () => {
    const c = newCard(word('a'), 'a', now.toISOString());
    expect(pickQuizType(c, true)).toBe('meaning');
    expect(pickQuizType({ ...c, reps: 1 }, true)).toBe('blank');
    expect(pickQuizType({ ...c, reps: 2 }, true)).toBe('meaning');
    expect(pickQuizType({ ...c, reps: 1 }, false)).toBe('meaning');
  });
});
