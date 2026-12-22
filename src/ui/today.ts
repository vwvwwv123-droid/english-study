// 오늘 할 일 화면 (F11). 복습 → 새 글 → Part 5를 버튼 하나로 이어서 한다.
import { GENRE_LABEL } from '../domain/labels';
import { dueCards } from '../domain/review';
import { defaultSettings, validateSettings } from '../domain/settings';
import { isToday, nextStep, pickPassage, reviewsLeftToday, todaySteps, type StepKey, type TodayStep } from '../domain/today';
import type { Settings } from '../domain/types';
import { loadPassageList, type PassageMeta } from '../store/content';
import { LOCAL_USER_ID, nowIso } from '../store/user';
import type { AppContext } from './app';
import { h, iconLink } from './dom';
import { loadCards } from './review';

// 설정은 바꾸는 즉시 저장한다. 저장을 차례로 하고, 읽기는 저장이 끝난 뒤에 한다 (바꾸고 바로 홈에 가도 새 값이 보이게)
let saving: Promise<unknown> = Promise.resolve();

export async function loadSettings(ctx: AppContext): Promise<Settings> {
  await saving;
  return readSettings(ctx);
}

/** 바꾼 항목만 저장한다. 저장 직전에 다시 읽어서, 그 사이 다른 기기에서 받은 값을 덮어쓰지 않는다. undefined = 비우기 */
export function updateSettings(ctx: AppContext, patch: Partial<Settings>): Promise<Settings> {
  const run = saving.then(async () => {
    const next: Settings = { ...(await readSettings(ctx)), ...patch, updatedAt: nowIso() };
    if (next.targetScore === undefined) delete next.targetScore;
    if (next.targetDate === undefined) delete next.targetDate;
    const errors = validateSettings(next);
    if (errors.length) throw new Error(errors.join(', '));
    await ctx.db.saveSettings(next);
    return next;
  });
  saving = run.catch(() => undefined);
  return run;
}

async function readSettings(ctx: AppContext): Promise<Settings> {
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
export async function loadToday(ctx: AppContext): Promise<TodayState> {
  const [settings, words, reviewLogs, attempts, readings, list] = await Promise.all([
    loadSettings(ctx),
    ctx.db.listUserWords(LOCAL_USER_ID),
    ctx.db.listUserReviewLogs(LOCAL_USER_ID),
    ctx.db.listAttempts(LOCAL_USER_ID),
    ctx.db.listReadingLogs(LOCAL_USER_ID),
    loadPassageList(),
  ]);
  const cards = await loadCards(ctx, words);
  // 지금 시각은 카드를 만든 뒤에 잰다. 먼저 재면 방금 만든 카드가 "아직 때가 안 됨"이 된다
  const now = new Date();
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
  return ctx.query.has('today') ? h('a', { class: 'btn hi big', href: '#/today/next' }, '다음 단계 →') : null;
}

const UNIT: Record<StepKey, string> = { review: '개 남음', passage: '편 남음', part5: '문제 남음' };

/** 할 일 세 칸 (홈과 오늘 할 일 화면이 같이 쓴다). 칸 자체가 버튼이고, 지금 할 칸만 노랗고 크다 */
export function stepTiles(s: TodayState): HTMLElement {
  const next = nextStep(s.steps);
  const label: Record<StepKey, string> = {
    review: '단어 복습',
    passage: s.passage ? `${GENRE_LABEL[s.passage.genre]} 읽기` : '글 읽기',
    part5: 'Part 5',
  };
  // 끝낸 칸을 누르면 오늘 할 일과 상관없이 더 할 수 있는 화면으로
  const more: Record<StepKey, string> = { review: '#/review', passage: '#/read', part5: '#/part5' };
  return h('div', { class: 'trio' },
    ...s.steps.map((st) => {
      const now = st.key === next;
      const note = st.complete ? (st.goal === 0 ? '할 게 없어요' : '다 했어요') : now ? '이거 할 차례' : UNIT[st.key];
      return h('a', { class: st.complete ? 'done' : now ? 'now' : '', href: st.complete ? more[st.key] : stepHref(st.key, s) },
        h('span', { class: 't' }, label[st.key]),
        h('b', {}, String(st.complete ? st.done : st.goal - st.done)),
        h('span', { class: 'n' }, note));
    }),
  );
}

export async function renderToday(root: HTMLElement, ctx: AppContext): Promise<void> {
  const s = await loadToday(ctx);
  const finished = !nextStep(s.steps);
  root.append(
    h('header', { class: 'top' }, iconLink('back', '홈으로', '#/'), h('h1', {}, '오늘 할 일'), h('a', { class: 'btn small', href: '#/settings' }, '목표량')),
    h('h2', { class: 'ask-today', role: 'status' }, finished ? '오늘 할 일, 다 끝냈어요' : '오늘은 뭐부터 할까요?'),
    stepTiles(s),
    finished ? h('p', { class: 'muted' }, '더 하고 싶으면 칸을 눌러 이어서 할 수 있어요.') : '',
  );
}
