import { describe, expect, it } from 'vitest';
import { DEFAULT_DAILY } from './settings';
import { isToday, nextStep, pickPassage, reviewsLeftToday, todaySteps } from './today';

const zero = { reviewsDoneToday: 0, dueNow: 0, passagesReadToday: 0, part5DoneToday: 0 };

describe('오늘 할 일', () => {
  it('복습할 카드가 없으면 복습은 끝난 것, 다음은 새 글', () => {
    const steps = todaySteps(DEFAULT_DAILY, zero);
    expect(steps[0]).toMatchObject({ key: 'review', goal: 0, complete: true });
    expect(nextStep(steps)).toBe('passage');
  });
  it('복습 → 새 글 → Part 5 순서로 넘어간다', () => {
    expect(nextStep(todaySteps(DEFAULT_DAILY, { ...zero, dueNow: 3 }))).toBe('review');
    expect(nextStep(todaySteps(DEFAULT_DAILY, { ...zero, reviewsDoneToday: 3, passagesReadToday: 1 }))).toBe('part5');
    expect(nextStep(todaySteps(DEFAULT_DAILY, { ...zero, passagesReadToday: 1, part5DoneToday: 10 }))).toBeUndefined();
  });
  it('복습은 하루 목표량을 채우면 남은 카드가 있어도 끝', () => {
    const s = { ...DEFAULT_DAILY, dailyReviews: 5 };
    const steps = todaySteps(s, { ...zero, reviewsDoneToday: 5, dueNow: 20 });
    expect(steps[0]).toMatchObject({ done: 5, goal: 5, complete: true });
    expect(reviewsLeftToday(s, 5)).toBe(0);
    expect(reviewsLeftToday(s, 2)).toBe(3);
  });
  it('목표량을 0으로 두면 그 단계는 건너뛴다', () => {
    const s = { ...DEFAULT_DAILY, dailyPassages: 0 };
    expect(nextStep(todaySteps(s, zero))).toBe('part5');
  });
  it('오늘인지는 기기 시간 날짜로 본다', () => {
    const now = new Date(2026, 11, 21, 9, 0);
    expect(isToday(new Date(2026, 11, 21, 0, 5).toISOString(), now)).toBe(true);
    expect(isToday(new Date(2026, 11, 20, 23, 55).toISOString(), now)).toBe(false);
  });
});

describe('새 글 고르기', () => {
  const list = [{ id: 'p2', level: 'B1' }, { id: 'p1', level: 'A2' }, { id: 'p3', level: 'A2' }];
  it('안 읽은 글 중 쉬운 것부터', () => {
    expect(pickPassage(list, new Map())?.id).toBe('p1');
    expect(pickPassage(list, new Map([['p1', '2026-12-20']]))?.id).toBe('p3');
  });
  it('다 읽었으면 가장 오래전에 읽은 글', () => {
    const read = new Map([['p1', '2026-12-20'], ['p2', '2026-12-18'], ['p3', '2026-12-19']]);
    expect(pickPassage(list, read)?.id).toBe('p2');
  });
});
