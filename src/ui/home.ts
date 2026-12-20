import { GENRE_LABEL } from '../domain/labels';
import type { Genre } from '../domain/types';
import { wrongNote } from '../domain/part5';
import { dueCards } from '../domain/review';
import { daysUntil } from '../domain/settings';
import { localDay, nextStep } from '../domain/today';
import { loadPart5, loadPassageList } from '../store/content';
import { LOCAL_USER_ID } from '../store/user';
import type { AppContext } from './app';
import { h } from './dom';
import { loadCards } from './review';
import { loadToday } from './today';

let filter: Genre | 'all' = 'all';

export async function renderHome(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [list, words, today, part5, attempts] = await Promise.all([
    loadPassageList(), ctx.db.listUserWords(LOCAL_USER_ID), loadToday(ctx), loadPart5(), ctx.db.listAttempts(LOCAL_USER_ID),
  ]);
  const now = new Date();
  const due = dueCards(await loadCards(ctx, words), now, today.reviewLimit).length;
  const wrong = Object.values(wrongNote(part5.questions, attempts)).reduce((n, qs) => n + qs.length, 0);
  const { targetScore, targetDate } = today.settings;
  const dday = daysUntil(targetDate, localDay(now));
  const goal = [
    targetScore ? `목표 ${targetScore}점` : '',
    dday === undefined || dday < 0 ? '' : dday === 0 ? 'D-day' : `D-${dday}`,
  ].filter(Boolean).join(' · ');
  const stepsLeft = today.steps.filter((s) => !s.complete).length;

  const header = h('header', { class: 'top' },
    h('h1', {}, '영어공부'),
    h('a', { class: 'btn small', href: '#/settings', 'aria-label': '설정' }, '⚙ 설정'),
  );
  const dash = h('section', { class: 'dash' },
    goal ? h('p', { class: 'goal' }, goal) : h('a', { class: 'muted small', href: '#/settings' }, '목표 점수·시험 날짜 정하기'),
    h('a', { class: 'btn big' + (nextStep(today.steps) ? ' primary' : ''), href: '#/today' },
      '오늘 할 일', h('span', { class: 'small' }, stepsLeft ? ` · ${stepsLeft}단계 남음` : ' · 끝 ✓')),
    h('div', { class: 'row' },
      h('a', { class: 'btn' + (due > 0 ? ' primary' : ''), href: '#/review' }, `복습 ${due}`),
      h('a', { class: 'btn', href: '#/part5' }, 'Part 5'),
      h('a', { class: 'btn', href: '#/wrong' }, `오답 노트 ${wrong}`),
      h('a', { class: 'btn', href: '#/words' }, `내 단어장 ${words.length}`),
    ),
  );

  const genres = Object.keys(GENRE_LABEL) as Genre[];
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': '글 종류' });
  const listEl = h('ul', { class: 'passages' });

  const draw = () => {
    chips.replaceChildren(
      ...(['all', ...genres] as const).map((g) =>
        h('button', {
          class: 'chip' + (filter === g ? ' on' : ''),
          'aria-pressed': String(filter === g),
          onclick: () => { filter = g; draw(); },
        }, g === 'all' ? '전체' : GENRE_LABEL[g]),
      ),
    );
    const shown = list.filter((p) => filter === 'all' || p.genre === filter);
    listEl.replaceChildren(
      ...shown.map((p) =>
        h('li', {},
          h('a', { href: `#/p/${p.id}` },
            h('span', { class: 'tag' }, GENRE_LABEL[p.genre] + (today.readIds.has(p.id) ? ' · 읽음 ✓' : '')),
            h('strong', {}, p.title),
            h('span', { class: 'muted' }, `${p.level} · ${p.wordCount}단어 · ${p.topic}`),
          ),
        ),
      ),
    );
  };
  draw();
  root.append(header, dash, h('p', { class: 'muted' }, 'Part 7 글 종류별로 골라 읽어요. 모르는 단어는 눌러 보세요.'), chips, listEl);
}
