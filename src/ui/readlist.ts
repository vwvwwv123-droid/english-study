// 글 목록 (읽기 탭). Part 7 글 종류별로 고른다 (F14)
import { GENRE_LABEL } from '../domain/labels';
import type { Genre } from '../domain/types';
import { loadPassageList } from '../store/content';
import type { AppContext } from './app';
import { h, icon } from './dom';
import { loadToday } from './today';

let filter: Genre | 'all' = 'all';

export async function renderReadList(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [list, today] = await Promise.all([loadPassageList(), loadToday(ctx)]);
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
            h('span', { class: 'info' },
              h('strong', {}, p.title),
              h('span', { class: 'small muted' }, `${p.level} · ${p.wordCount}단어 · ${p.topic}`, today.readIds.has(p.id) ? h('span', { class: 'read-mark' }, ' · 읽음 ✓') : null),
            ),
            icon('arrow', 18),
          ),
        ),
      ),
    );
  };
  draw();
  root.append(
    h('header', { class: 'top' }, h('h1', {}, '읽기')),
    h('p', { class: 'muted small', style: 'margin-top: 0' }, 'Part 7 글 종류별로 골라 읽어요. 모르는 단어는 눌러 보세요.'),
    chips, listEl,
  );
}
