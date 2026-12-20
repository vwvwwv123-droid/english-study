// 복습 규칙: 카드 만들기, 오늘 복습할 카드 고르기, 채점 반영 (설계 5장 "복습").
import { preview, type Memory } from './fsrs';
import type { Card, Rating, ReviewLog, UserWord } from './types';

/** 담은 단어 하나에 카드 한 장 (영→한). 처음엔 바로 복습 대상 */
export function newCard(word: UserWord, id: string, now: string): Card {
  return { id, userId: word.userId, userWordId: word.id, kind: 'en-ko', stability: 0, difficulty: 0, due: now, reps: 0, lapses: 0 };
}

/** 카드가 없는 단어(M2 때 담은 단어 포함)에 카드를 만든다 */
export function cardsToCreate(words: UserWord[], cards: Card[], makeId: (w: UserWord) => string, now: string): Card[] {
  const has = new Set(cards.filter((c) => c.kind === 'en-ko').map((c) => c.userWordId));
  return words.filter((w) => !has.has(w.id)).map((w) => newCard(w, makeId(w), now));
}

/** 카드 id는 단어 id로 정한다 (D17). 폰과 PC가 같은 단어에 따로 카드를 만들어도 같은 카드가 된다 */
export const cardIdOf = (w: UserWord): string => `${w.id}.en-ko`;

/** 복습할 때가 된 카드. 오래 밀린 것부터, 하루 목표량(limit)까지 */
export function dueCards(cards: Card[], now: Date, limit: number): Card[] {
  return cards
    .filter((c) => Date.parse(c.due) <= now.getTime())
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, limit);
}

export function memoryOf(card: Card): Memory | undefined {
  if (card.reps === 0 || !card.lastReviewedAt) return undefined;
  return { stability: card.stability, difficulty: card.difficulty, lastReviewedAt: card.lastReviewedAt };
}

/** 채점 결과를 카드에 반영한 새 카드 (원래 카드는 그대로) */
export function applyRating(card: Card, rating: Rating, now: Date): Card {
  const next = preview(memoryOf(card), now)[rating];
  return {
    ...card,
    stability: next.stability,
    difficulty: next.difficulty,
    due: next.due.toISOString(),
    reps: card.reps + 1,
    lapses: card.lapses + (rating === 1 && card.reps > 0 ? 1 : 0),
    lastReviewedAt: now.toISOString(),
  };
}

/** 복습 한 번의 기록 (추가만, D3) */
export function reviewLogOf(card: Card, rating: Rating, quizType: string, answerMs: number, now: Date, id: string): ReviewLog {
  return { id, userId: card.userId, cardId: card.id, rating, quizType, answerMs: Math.max(0, Math.round(answerMs)), reviewedAt: now.toISOString() };
}
