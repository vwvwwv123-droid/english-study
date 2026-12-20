import { isFontId } from './fonts';
import type { Settings } from './types';

export const DEFAULT_DAILY = { dailyReviews: 50, dailyPassages: 1, dailyPart5: 10 } as const;

/** 아직 설정을 저장한 적 없을 때 쓰는 값 (목표 점수·날짜는 비움) */
export function defaultSettings(userId: string, now: string): Settings {
  return { userId, ...DEFAULT_DAILY, updatedAt: now };
}

/** 설정값이 규칙에 맞는지 검사한다. 문제가 없으면 빈 배열. */
export function validateSettings(s: Settings): string[] {
  const errors: string[] = [];
  if (s.targetScore !== undefined) {
    if (!Number.isInteger(s.targetScore) || s.targetScore < 10 || s.targetScore > 990 || s.targetScore % 5 !== 0) {
      errors.push('목표 점수는 10~990점, 5점 단위');
    }
  }
  if (s.targetDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(s.targetDate)) {
    errors.push('시험 날짜는 YYYY-MM-DD');
  }
  for (const [area, id] of Object.entries(s.fonts ?? {})) {
    if (!isFontId(id)) errors.push(`글씨체가 잘못됨: ${area}`);
  }
  for (const k of ['dailyReviews', 'dailyPassages', 'dailyPart5'] as const) {
    if (!Number.isInteger(s[k]) || s[k] < 0) errors.push(k + '는 0 이상의 정수');
  }
  return errors;
}

/** 시험까지 남은 날 (D-day). 날짜가 없으면 undefined. 오늘이 시험날이면 0. */
export function daysUntil(targetDate: string | undefined, today: string): number | undefined {
  if (!targetDate) return undefined;
  const ms = Date.parse(targetDate + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z');
  return Math.round(ms / 86_400_000);
}
