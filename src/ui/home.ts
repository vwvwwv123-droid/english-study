import { GENRE_LABEL } from '../domain/labels';
import type { Genre } from '../domain/types';
import { dueCards } from '../domain/review';
import { DEFAULT_DAILY } from '../domain/settings';
import { loadPassageList } from '../store/content';
import { LOCAL_USER_ID } from '../store/user';
import type { AppContext } from './app';
import { h } from './dom';
import { loadCards } from './review';

let filter: Genre | 'all' = 'all';

export async function renderHome(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [list, words] = await Promise.all([loadPassageList(), ctx.db.listUserWords(LOCAL_USER_ID)]);
  const due = dueCards(await loadCards(ctx, words), new Date(), DEFAULT_DAILY.dailyReviews).length;

  const header = h('header', { class: 'top' },
    h('h1', {}, '영어공부'),
    h('div', { class: 'row' },
      h('a', { class: 'btn' + (due > 0 ? ' primary' : ''), href: '#/review' }, `복습 ${due}`),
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
            h('span', { class: 'tag' }, GENRE_LABEL[p.genre]),
            h('strong', {}, p.title),
            h('span', { class: 'muted' }, `${p.level} · ${p.wordCount}단어 · ${p.topic}`),
          ),
        ),
      ),
    );
  };
  draw();
  root.append(header, h('p', { class: 'muted' }, 'Part 7 글 종류별로 골라 읽어요. 모르는 단어는 눌러 보세요.'), chips, listEl);
}
