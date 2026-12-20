// 홈 (2026-12-21 디자인): 목표·D-day, 오늘 할 일 카드, 바로 가기 타일, 다음에 읽을 글
import { GENRE_LABEL } from '../domain/labels';
import { wrongNote } from '../domain/part5';
import { dueCards } from '../domain/review';
import { daysUntil } from '../domain/settings';
import { localDay } from '../domain/today';
import { loadPart5 } from '../store/content';
import { LOCAL_USER_ID } from '../store/user';
import type { AppContext } from './app';
import { h, icon, iconLink } from './dom';
import { loadCards } from './review';
import { loadToday, nextButton, stepList } from './today';

export async function renderHome(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [words, today, part5, attempts] = await Promise.all([
    ctx.db.listUserWords(LOCAL_USER_ID), loadToday(ctx), loadPart5(), ctx.db.listAttempts(LOCAL_USER_ID),
  ]);
  const now = new Date();
  const due = dueCards(await loadCards(ctx, words), now, today.reviewLimit).length;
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

  const doneCount = today.steps.filter((s) => s.complete).length;
  // 형광펜(노란 타일)은 지금 할 것 하나에만: 복습 → 오답 노트 순
  const hi = due > 0 ? 'review' : wrong > 0 ? 'wrong' : '';
  const tile = (key: string, href: string, label: string, n: number, note: string) =>
    h('a', { class: 'tile' + (hi === key ? ' hi' : ''), href },
      h('span', { class: 'label' }, label), h('span', { class: 'val' }, h('b', {}, String(n)), h('span', {}, note)));

  const p = today.passage;
  root.append(
    h('header', { class: 'top' }, h('h1', {}, '영어공부'), iconLink('gear', '설정', '#/settings')),
    goal,
    h('section', { class: 'today-card' },
      h('div', { class: 'head' }, h('a', { href: '#/today' }, '오늘 할 일'), h('span', {}, `${doneCount} / 3 완료`)),
      stepList(today),
      nextButton(today),
    ),
    h('div', { class: 'tiles' },
      tile('review', '#/review', '복습', due, '지금 할 카드'),
      tile('wrong', '#/wrong', '오답 노트', wrong, '다시 풀 문제'),
      tile('part5', '#/part5', 'Part 5', part5.questions.length, '품사 자리'),
      tile('words', '#/words', '내 단어장', words.length, '담은 단어'),
    ),
    ...(p
      ? [
          h('div', { class: 'section-head' }, h('h2', {}, '다음에 읽을 글'), h('a', { href: '#/read' }, '전체 보기')),
          h('ul', { class: 'passages' }, h('li', {}, h('a', { href: `#/p/${p.id}` },
            h('span', { class: 'tag' }, GENRE_LABEL[p.genre]),
            h('span', { class: 'info' }, h('strong', {}, p.title), h('span', { class: 'small muted' }, `${p.level} · ${p.wordCount}단어 · ${p.topic}`)),
            icon('arrow', 18)))),
        ]
      : []),
  );
}
