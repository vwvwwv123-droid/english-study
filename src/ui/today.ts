// 오늘 할 일 화면 (F11). 복습 → 새 글 → Part 5를 버튼 하나로 이어서 한다.
import { dueCards } from '../domain/review';
import { defaultSettings } from '../domain/settings';
import { isToday, nextStep, pickPassage, reviewsLeftToday, todaySteps, type StepKey, type TodayStep } from '../domain/today';
import type { Settings } from '../domain/types';
import { loadPassageList, type PassageMeta } from '../store/content';
import { LOCAL_USER_ID, nowIso } from '../store/user';
import type { AppContext } from './app';
import { h } from './dom';
import { loadCards } from './review';

const STEP_LABEL: Record<StepKey, string> = { review: '복습', passage: '새 글 읽기', part5: 'Part 5 문제' };

export async function loadSettings(ctx: AppContext): Promise<Settings> {
  return (await ctx.db.getSettings(LOCAL_USER_ID)) ?? defaultSettings(LOCAL_USER_ID, nowIso());
}

export interface TodayState {
  settings: Settings;
  steps: TodayStep[];
  passage: PassageMeta | undefined;
  readIds: Set<string>;
  reviewLimit: number; // 지금 복습 화면에 낼 카드 수
  part5Left: number;
}

/** 기록에서 오늘 한 양을 센다 (따로 저장하지 않음, 설계 5장) */
export async function loadToday(ctx: AppContext, now = new Date()): Promise<TodayState> {
  const [settings, words, reviewLogs, attempts, readings, list] = await Promise.all([
    loadSettings(ctx),
    ctx.db.listUserWords(LOCAL_USER_ID),
    ctx.db.listUserReviewLogs(LOCAL_USER_ID),
    ctx.db.listAttempts(LOCAL_USER_ID),
    ctx.db.listReadingLogs(LOCAL_USER_ID),
    loadPassageList(),
  ]);
  const cards = await loadCards(ctx, words);
  const reviewsDoneToday = reviewLogs.filter((l) => isToday(l.reviewedAt, now)).length;
  const part5DoneToday = attempts.filter((a) => isToday(a.at, now)).length;
  const finished = readings.filter((r) => r.finishedAt);
  const lastRead = new Map<string, string>();
  for (const r of finished) if ((lastRead.get(r.passageId) ?? '') < r.finishedAt!) lastRead.set(r.passageId, r.finishedAt!);
  const reviewLimit = reviewsLeftToday(settings, reviewsDoneToday);
  const steps = todaySteps(settings, {
    reviewsDoneToday,
    dueNow: dueCards(cards, now, Infinity).length,
    passagesReadToday: finished.filter((r) => isToday(r.finishedAt!, now)).length,
    part5DoneToday,
  });
  return {
    settings, steps, reviewLimit,
    passage: pickPassage(list, lastRead),
    readIds: new Set(lastRead.keys()),
    part5Left: Math.max(0, settings.dailyPart5 - part5DoneToday),
  };
}

function stepHref(key: StepKey, s: TodayState): string {
  if (key === 'review') return '#/review?today=1';
  if (key === 'passage') return s.passage ? `#/p/${s.passage.id}?today=1` : '#/today';
  return '#/part5?today=1';
}

/** 다음 단계로 바로 이동 (각 단계 끝의 「다음 단계」 버튼). 다 끝났으면 오늘 할 일 화면 */
export async function goNextStep(ctx: AppContext): Promise<void> {
  const s = await loadToday(ctx);
  const next = nextStep(s.steps);
  location.replace(next ? stepHref(next, s) : '#/today');
}

/** 각 단계 끝에 두는 버튼: 오늘 할 일에서 왔으면 다음 단계로 */
export function nextStepButton(ctx: AppContext): HTMLElement | null {
  return ctx.query.has('today') ? h('a', { class: 'btn primary', href: '#/today/next' }, '다음 단계 →') : null;
}

export async function renderToday(root: HTMLElement, ctx: AppContext): Promise<void> {
  const s = await loadToday(ctx);
  const next = nextStep(s.steps);
  root.append(
    h('header', { class: 'top' }, h('a', { class: 'btn small', href: '#/' }, '← 홈'), h('h1', {}, '오늘 할 일'), h('a', { class: 'btn small', href: '#/settings' }, '목표량')),
    h('ol', { class: 'steps' },
      ...s.steps.map((st) =>
        h('li', { class: st.complete ? 'done' : st.key === next ? 'now' : '' },
          h('span', { class: 'mark' }, st.complete ? '✓' : ''),
          h('strong', {}, STEP_LABEL[st.key]),
          h('span', { class: 'muted' }, st.key === 'review' && st.goal === 0 ? '복습할 단어 없음' : `${st.done} / ${st.goal}`),
          st.key === 'passage' && !st.complete && s.passage ? h('span', { class: 'muted small' }, s.passage.title) : null,
        ),
      ),
    ),
    next
      ? h('a', { class: 'btn primary big', href: stepHref(next, s) }, s.steps.some((st) => st.done > 0) ? '이어서 하기' : '시작하기')
      : h('div', { class: 'feedback ok' }, h('strong', {}, '오늘 할 일 끝 🎉'), h('span', {}, '내일 또 만나요.')),
  );
}
