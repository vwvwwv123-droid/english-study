// 오늘 할 일 (F11): 복습 → 새 글 → Part 5. 따로 저장하지 않고 기록에서 그때그때 계산한다 (설계 5장).
import type { Settings } from './types';

export type StepKey = 'review' | 'passage' | 'part5';

export interface TodayStep {
  key: StepKey;
  done: number; // 오늘 한 양
  goal: number; // 오늘 목표량
  complete: boolean;
}

export interface TodayInput {
  reviewsDoneToday: number;
  dueNow: number; // 지금 복습할 때가 된 카드 수 (하루 한도 적용 전)
  passagesReadToday: number;
  part5DoneToday: number;
}

/** 기기 시간 기준 날짜 (YYYY-MM-DD) */
export function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isToday(iso: string, now: Date): boolean {
  return localDay(new Date(iso)) === localDay(now);
}

/** 오늘 더 복습할 수 있는 카드 수 (하루 목표량 - 오늘 한 수) */
export function reviewsLeftToday(s: Pick<Settings, 'dailyReviews'>, doneToday: number): number {
  return Math.max(0, s.dailyReviews - doneToday);
}

export function todaySteps(s: Pick<Settings, 'dailyReviews' | 'dailyPassages' | 'dailyPart5'>, t: TodayInput): TodayStep[] {
  // 복습 목표 = 오늘 한 것 + 지금 남은 것 (하루 목표량까지). 복습할 카드가 없으면 끝난 것
  const reviewGoal = Math.min(s.dailyReviews, t.reviewsDoneToday + t.dueNow);
  return [
    { key: 'review', done: Math.min(t.reviewsDoneToday, reviewGoal), goal: reviewGoal, complete: t.dueNow === 0 || t.reviewsDoneToday >= s.dailyReviews },
    { key: 'passage', done: Math.min(t.passagesReadToday, s.dailyPassages), goal: s.dailyPassages, complete: t.passagesReadToday >= s.dailyPassages },
    { key: 'part5', done: Math.min(t.part5DoneToday, s.dailyPart5), goal: s.dailyPart5, complete: t.part5DoneToday >= s.dailyPart5 },
  ];
}

/** 아직 안 끝난 첫 단계. 다 끝났으면 undefined */
export function nextStep(steps: TodayStep[]): StepKey | undefined {
  return steps.find((s) => !s.complete)?.key;
}

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** 새 글: 안 읽은 글 중 쉬운 것부터. 다 읽었으면 가장 오래전에 읽은 글 (M7에서 모르는 단어 비율로 바꾼다) */
export function pickPassage<P extends { id: string; level: string }>(list: P[], lastReadAt: Map<string, string>): P | undefined {
  const unread = list.filter((p) => !lastReadAt.has(p.id));
  if (unread.length) return [...unread].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.id.localeCompare(b.id))[0];
  return [...list].sort((a, b) => lastReadAt.get(a.id)!.localeCompare(lastReadAt.get(b.id)!))[0];
}
