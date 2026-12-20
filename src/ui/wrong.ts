// 오답 노트 (F13): 마지막에 틀린 문제를 원인별로 모아 다시 푼다
import { CAUSE_LABEL } from '../domain/labels';
import { wrongNote } from '../domain/part5';
import type { WrongCause } from '../domain/types';
import { loadPart5 } from '../store/content';
import { LOCAL_USER_ID } from '../store/user';
import type { AppContext } from './app';
import { h } from './dom';

export async function renderWrong(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [part5, attempts] = await Promise.all([loadPart5(), ctx.db.listAttempts(LOCAL_USER_ID)]);
  const note = wrongNote(part5.questions, attempts);
  const causes = (Object.keys(CAUSE_LABEL) as WrongCause[]).filter((c) => note[c].length > 0);
  root.append(
    h('header', { class: 'top' }, h('a', { class: 'btn small', href: '#/' }, '← 홈'), h('h1', {}, '오답 노트'), h('span', {})),
    h('p', { class: 'muted' }, '다시 풀어서 맞히면 노트에서 빠져요.'),
  );
  if (causes.length === 0) {
    root.append(h('p', {}, '틀린 문제가 없어요.'));
    return;
  }
  for (const c of causes) {
    root.append(
      h('section', { class: 'wrong-group' },
        h('div', { class: 'row' },
          h('h2', { class: 'grow' }, `${CAUSE_LABEL[c]} ${note[c].length}`),
          h('a', { class: 'btn primary small', href: `#/part5?cause=${c}` }, '다시 풀기'),
        ),
        h('ul', { class: 'words' }, ...note[c].map((q) => h('li', {}, q.stem))),
      ),
    );
  }
}
