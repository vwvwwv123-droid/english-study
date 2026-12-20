// 오답 노트 (F13): 마지막에 틀린 문제를 원인별로 모아 다시 푼다
import { CAUSE_LABEL } from '../domain/labels';
import { lastAttempts, wrongNote } from '../domain/part5';
import type { WrongCause } from '../domain/types';
import { loadPart5 } from '../store/content';
import { LOCAL_USER_ID } from '../store/user';
import type { AppContext } from './app';
import { h, icon } from './dom';

const SHORT: Record<WrongCause, string> = { grammar: '문법', word: '단어', reading: '해석', time: '시간' };
const ORDER: WrongCause[] = ['grammar', 'word', 'reading', 'time'];
const TOP_LABEL: Record<WrongCause, string> = { grammar: '문법(자리)', word: '모르는 단어', reading: '해석', time: '시간 부족' };

export async function renderWrong(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [part5, attempts] = await Promise.all([loadPart5(), ctx.db.listAttempts(LOCAL_USER_ID)]);
  const note = wrongNote(part5.questions, attempts);
  const last = lastAttempts(attempts);
  const total = ORDER.reduce((n, c) => n + note[c].length, 0);
  const top = [...ORDER].sort((a, b) => note[b].length - note[a].length)[0]!;

  root.append(
    h('header', { class: 'top' }, h('h1', {}, '기록')),
    h('div', { class: 'row', style: 'justify-content: space-between; align-items: baseline; margin-bottom: 10px' },
      h('h1', { style: 'font-size: 26px' }, '오답 노트'), h('span', { class: 'num', style: 'font-size: 26px; font-weight: 700' }, String(total))),
  );
  if (total === 0) {
    root.append(h('p', {}, '틀린 문제가 없어요.'), h('p', { class: 'muted small' }, 'Part 5에서 틀리면 원인과 함께 여기에 모여요. 다시 풀어 맞히면 빠져요.'));
    return;
  }
  root.append(
    h('div', { class: 'cause-bar', role: 'img', 'aria-label': ORDER.map((c) => `${SHORT[c]} ${note[c].length}`).join(', ') },
      ...ORDER.map((c) => h('i', { style: `flex: ${note[c].length}` }))),
    h('div', { class: 'legend' }, ...ORDER.map((c) => h('span', {}, note[c].length ? h('b', {}, `${SHORT[c]} ${note[c].length}`) : `${SHORT[c]} 0`))),
    h('p', { class: 'src-sent', style: 'font-family: var(--font-ui); font-size: 13px; margin-bottom: 18px' },
      '가장 많은 원인: ', h('b', {}, TOP_LABEL[top]), '. 다시 풀어 맞히면 노트에서 빠져요.'),
  );
  for (const c of ORDER.filter((x) => note[x].length > 0)) {
    root.append(
      h('section', { class: 'wrong-group' },
        h('div', { class: 'row' },
          h('h2', { class: 'grow' }, CAUSE_LABEL[c] + ' ', h('span', { class: 'num' }, String(note[c].length))),
          h('a', { class: 'btn primary small', href: `#/part5?cause=${c}` }, '다시 풀기'),
        ),
        ...note[c].map((q) => {
          const a = last.get(q.id);
          const [before, after] = q.stem.split('_____');
          return h('div', { class: 'q-card' },
            h('div', { class: 'stem' }, before, h('span', { class: 'muted' }, '_____'), after),
            h('div', { class: 'ans' },
              a ? h('span', { class: 'mine' }, q.choices[a.chosen] ?? '') : null, icon('arrow', 14), h('span', { class: 'right' }, q.choices[q.answer]!)));
        }),
      ),
    );
  }
}
