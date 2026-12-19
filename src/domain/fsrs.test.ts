import { describe, expect, it } from 'vitest';
import { at8, intervalDays, intervalLabel, preview, retrievability } from './fsrs';

const now = new Date(2026, 11, 20, 14, 0); // 기기 시간 2026-12-20 14:00

describe('FSRS', () => {
  it('목표 기억률 90%: 간격 = 안정도, 그때 기억률 90%', () => {
    expect(intervalDays(10)).toBeCloseTo(10, 6);
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 6);
  });

  it('처음 본 카드: 몰라요는 10분 뒤, 나머지는 N일 뒤 아침 8시', () => {
    const p = preview(undefined, now);
    expect(p[1].due.getTime() - now.getTime()).toBe(10 * 60_000);
    expect(p[1].days).toBe(0);
    for (const g of [2, 3, 4] as const) {
      expect(p[g].due.getHours()).toBe(8);
      expect(p[g].due.getDate()).toBe(new Date(2026, 11, 20 + p[g].days).getDate());
    }
    // FSRS-5 기본값: 처음 안정도 = 가중치 0~3
    expect(p[3].stability).toBeCloseTo(3.173, 3);
    expect([p[2].days, p[3].days, p[4].days]).toEqual([1, 3, 16]);
  });

  it('간격 순서: 어려움 <= 알아요 < 쉬움', () => {
    const mem = { stability: 5, difficulty: 6, lastReviewedAt: new Date(2026, 11, 15, 8).toISOString() };
    const p = preview(mem, now);
    expect(p[2].days).toBeLessThanOrEqual(p[3].days);
    expect(p[3].days).toBeLessThan(p[4].days);
  });

  it('제때 맞히면 간격이 늘고, 틀리면 안정도가 줄어든다', () => {
    const mem = { stability: 3, difficulty: 5, lastReviewedAt: new Date(2026, 11, 17, 8).toISOString() };
    const p = preview(mem, now);
    expect(p[3].stability).toBeGreaterThan(3);
    expect(p[1].stability).toBeLessThan(3);
    expect(p[1].difficulty).toBeGreaterThan(5); // 틀리면 어려워진다
    expect(p[4].difficulty).toBeLessThan(5);
  });

  it('같은 날 다시 보면 짧은 복습 규칙 (안정도가 크게 늘지 않는다)', () => {
    const mem = { stability: 3, difficulty: 5, lastReviewedAt: new Date(2026, 11, 20, 13, 50).toISOString() };
    expect(preview(mem, now)[3].stability).toBeLessThan(5);
  });

  it('난이도는 1~10 안', () => {
    let mem = { stability: 1, difficulty: 9.9, lastReviewedAt: new Date(2026, 11, 1).toISOString() };
    const p = preview(mem, now);
    expect(p[1].difficulty).toBeLessThanOrEqual(10);
    mem = { ...mem, difficulty: 1 };
    expect(preview(mem, now)[4].difficulty).toBeGreaterThanOrEqual(1);
  });

  it('아침 8시 맞추기, 간격 글자', () => {
    expect(at8(now.getTime()).getHours()).toBe(8);
    expect([0, 3, 45, 400].map(intervalLabel)).toEqual(['10분 뒤', '3일 뒤', '2개월 뒤', '1.1년 뒤']);
  });
});
