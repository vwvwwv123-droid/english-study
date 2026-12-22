import { isFontId } from './fonts';
import type { Settings } from './types';

export const DEFAULT_DAILY = { dailyReviews: 50, dailyPassages: 1, dailyPart5: 10 } as const;

export type DailyKey = keyof typeof DEFAULT_DAILY;

/** 하루 목표량 세 가지: 굴리는 숫자의 최대값과 간격. 간격에 없는 수(예: 43)는 직접 입력한다 */
export const DAILY_ITEMS: { key: DailyKey; label: string; unit: string; max: number; step: number }[] = [
  { key: 'dailyReviews', label: '단어 복습', unit: '개', max: 300, step: 5 },
  { key: 'dailyPassages', label: '글 읽기', unit: '편', max: 20, step: 1 },
  { key: 'dailyPart5', label: 'Part 5', unit: '문제', max: 100, step: 1 },
];

/** 굴리는 숫자 목록. 지금 값이 간격에 안 맞거나 최대보다 커도 목록에 끼워 넣는다 */
export function wheelValues(max: number, step: number, current: number): number[] {
  const out: number[] = [];
  for (let n = 0; n <= max; n += step) out.push(n);
  if (!out.includes(current)) out.push(current);
  return out.sort((a, b) => a - b);
}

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
