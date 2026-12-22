// 홈: 목표·D-day, 오늘 할 일 세 칸, 틀린 문제·단어장
import { wrongNote } from '../domain/part5';
import { daysUntil } from '../domain/settings';
import { localDay, nextStep } from '../domain/today';
import { loadPart5 } from '../store/content';
import { LOCAL_USER_ID } from '../store/user';
import type { AppContext } from './app';
import { h, iconLink } from './dom';
import { loadToday, stepTiles } from './today';

export async function renderHome(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [words, today, part5, attempts] = await Promise.all([
    ctx.db.listUserWords(LOCAL_USER_ID), loadToday(ctx), loadPart5(), ctx.db.listAttempts(LOCAL_USER_ID),
  ]);
  const now = new Date();
  const wrong = Object.values(wrongNote(part5.questions, attempts)).reduce((n, qs) => n + qs.length, 0);
  const { targetScore, targetDate } = today.settings;
  const dday = daysUntil(targetDate, localDay(now));
  const showDday = dday !== undefined && dday >= 0;

  const goal = targetScore || showDday
    ? h('div', { class: 'goal-row' },
        h('div', {}, h('div', { class: 'small muted' }, '토익 목표'), h('div', { class: 'goal-score' }, targetScore ? `${targetScore}점` : '점수 미정')),
        showDday
          ? h('div', {}, h('div', { class: 'small muted', style: 'text-align: right' }, `${new Date(targetDate + 'T00:00:00').toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} 시험`), h('div', { class: 'dday' }, dday === 0 ? 'D-day' : `D-${dday}`))
          : null)
    : h('p', {}, h('a', { href: '#/settings' }, '목표 점수·시험 날짜 정하기'));

  // 할 일 세 칸 + 그 밖의 것 두 줄. 같은 일을 두 군데에 두지 않는다 (설계 D18)
  const row = (href: string, label: string, note: string) =>
    h('a', { href }, h('strong', {}, label), h('span', {}, note));
  root.append(
    h('header', { class: 'top' }, h('h1', {}, '영어공부'), iconLink('gear', '설정', '#/settings')),
    goal,
    h('h2', { class: 'ask-today' }, nextStep(today.steps) ? '오늘은 뭐부터 할까요?' : '오늘 할 일, 다 끝냈어요'),
    stepTiles(today),
    h('div', { class: 'rows' },
      wrong > 0 ? row('#/wrong', `지난번에 틀린 ${wrong}문제`, '다시 풀기') : null,
      row('#/grammar', '문법 문제', `${Math.max(...part5.lessons.map((l) => l.no))}강까지`),
      row('#/words', '내 단어장', `${words.length}개`),
    ),
  );
}
