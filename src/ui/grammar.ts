// 문법 강의별 문제 (F18). 영어공부 노트에서 마친 강의를 골라 그 문법 문제만 푼다.
import { lessonProgress } from '../domain/part5';
import { loadPart5 } from '../store/content';
import { LOCAL_USER_ID } from '../store/user';
import type { AppContext } from './app';
import { h, iconLink } from './dom';

export async function renderGrammar(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [bank, attempts] = await Promise.all([loadPart5(), ctx.db.listAttempts(LOCAL_USER_ID)]);
  root.append(
    h('header', { class: 'top' }, iconLink('back', '홈으로', '#/'), h('h1', {}, '문법 문제')),
    h('p', { class: 'muted', style: 'margin-top: 0' }, '공부한 강의를 골라 그 문법만 풀어요. 오늘 할 일의 Part 5에도 섞여 나와요.'),
    h('div', { class: 'rows' },
      ...lessonProgress(bank.lessons, bank.questions, attempts).map(({ lesson, total, right, tried }) =>
        h('a', { href: `#/part5?lesson=${lesson.no}` },
          h('strong', {}, `${lesson.no}강 ${lesson.title}`),
          h('span', {}, tried === 0 ? '아직 안 풀었어요' : right === total ? '다 맞혔어요' : `${total}개 중 ${right}개 맞힘`)))),
  );
}
