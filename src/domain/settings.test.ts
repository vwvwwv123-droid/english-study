import { describe, expect, it } from 'vitest';
import { DAILY_ITEMS, DEFAULT_DAILY, daysUntil, validateSettings, wheelValues } from './settings';
import type { Settings } from './types';

const base: Settings = { userId: 'me', ...DEFAULT_DAILY, updatedAt: '2026-12-18T00:00:00Z' };

describe('설정 검사', () => {
  it('기본 설정은 통과', () => {
    expect(validateSettings(base)).toEqual([]);
  });
  it('목표 점수는 10~990, 5점 단위', () => {
    expect(validateSettings({ ...base, targetScore: 800 })).toEqual([]);
    expect(validateSettings({ ...base, targetScore: 803 })).toHaveLength(1);
    expect(validateSettings({ ...base, targetScore: 995 })).toHaveLength(1);
  });
  it('하루 목표량은 음수 불가', () => {
    expect(validateSettings({ ...base, dailyPart5: -1 })).toHaveLength(1);
  });
});

describe('굴리는 숫자 목록', () => {
  it('0부터 최대까지 간격대로', () => {
    expect(wheelValues(20, 5, 10)).toEqual([0, 5, 10, 15, 20]);
  });
  it('간격에 안 맞는 수는 제자리에 끼우고, 최대보다 큰 수도 버리지 않는다', () => {
    expect(wheelValues(20, 5, 12)).toEqual([0, 5, 10, 12, 15, 20]);
    expect(wheelValues(20, 5, 33)).toEqual([0, 5, 10, 15, 20, 33]);
  });
  it('기본 목표량은 모두 굴려서 고를 수 있다', () => {
    for (const it of DAILY_ITEMS) expect(DEFAULT_DAILY[it.key] % it.step).toBe(0);
  });
});

describe('D-day', () => {
  it('날짜가 없으면 표시 안 함', () => {
    expect(daysUntil(undefined, '2026-12-18')).toBeUndefined();
  });
  it('남은 날을 센다', () => {
    expect(daysUntil('2027-03-18', '2026-12-18')).toBe(90);
    expect(daysUntil('2026-12-18', '2026-12-18')).toBe(0);
  });
});
