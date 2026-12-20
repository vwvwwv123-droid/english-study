// Part 5 품사 자리 훈련 (F12) + 틀리면 원인 고르기 (F13)
import { CAUSE_LABEL, POS_LABEL } from '../domain/labels';
import { attemptOf, pickQuestions, wrongNote } from '../domain/part5';
import type { Question, WrongCause } from '../domain/types';
import { loadDictionary, loadPart5 } from '../store/content';
import { LOCAL_USER_ID, newId } from '../store/user';
import type { AppContext } from './app';
import { h, iconLink, toast } from './dom';
import { loadToday, nextStepButton } from './today';

const CAUSES = Object.keys(CAUSE_LABEL) as WrongCause[];

export async function renderPart5(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [part5, dict, attempts, today] = await Promise.all([loadPart5(), loadDictionary(), ctx.db.listAttempts(LOCAL_USER_ID), loadToday(ctx)]);
  const cause = ctx.query.get('cause') as WrongCause | null;
  const queue: Question[] = cause && cause in CAUSE_LABEL
    ? wrongNote(part5.questions, attempts)[cause]
    : pickQuestions(part5.questions, attempts, ctx.query.has('today') ? today.part5Left : today.settings.dailyPart5 || 10);
  const points = new Map(part5.examPoints.map((e) => [e.id, e]));

  const progress = h('span', { class: 'muted num small' });
  const stage = h('section', { class: 'quiz part5' });
  root.append(
    h('header', { class: 'top' }, iconLink('close', '그만하기', '#/'), h('h1', {}, cause ? '오답 다시 풀기' : 'Part 5 · 품사 자리'), progress),
    stage,
  );
  if (queue.length === 0) {
    stage.append(h('p', {}, cause ? '이 원인으로 틀린 문제가 없어요.' : '오늘 Part 5 목표를 다 풀었어요.'), nextStepButton(ctx) ?? h('a', { class: 'btn', href: '#/' }, '홈으로'));
    return;
  }

  let i = 0;
  let right = 0;
  const show = () => {
    const q = queue[i];
    progress.textContent = `${Math.min(i + 1, queue.length)} / ${queue.length}`;
    if (!q) {
      stage.replaceChildren(
        h('h2', {}, `${queue.length}문제 중 ${right}개 맞혔어요`),
        h('div', { class: 'row' },
          nextStepButton(ctx),
          h('a', { class: 'btn', href: '#/wrong' }, '오답 노트'),
          h('a', { class: 'btn', href: '#/' }, '홈으로'),
        ),
      );
      return;
    }
    const started = performance.now();
    const [before, after] = q.stem.split('_____');
    const gap = h('span', { class: 'gap' }, '_____');
    const save = async (chosen: number, c?: WrongCause): Promise<boolean> => {
      try {
        await ctx.db.addAttempt(attemptOf(q, chosen, performance.now() - started, new Date(), newId(), LOCAL_USER_ID, c));
        return true;
      } catch {
        toast('저장하지 못했어요');
        return false;
      }
    };
    const next = () => { i++; show(); };

    const choose = async (k: number) => {
      for (const b of choices) b.disabled = true;
      choices[q.answer]!.classList.add('right');
      const ok = k === q.answer;
      if (!ok) choices[k]!.classList.add('wrong');
      gap.textContent = q.choices[q.answer]!;
      gap.classList.add('done');
      const ep = 'examPointId' in q.target ? points.get(q.target.examPointId) : undefined;
      const family = ep ? dict.familyOf(ep.lexemeId) : [];
      const answerIds = new Set(dict.lookup(q.choices[q.answer]!).map((x) => x.lexeme.id));
      stage.append(
        h('section', { class: 'explain' },
          h('div', { class: 'verdict ' + (ok ? 'ok' : 'no') }, ok ? '정답!' : '아쉬워요'),
          h('div', {}, q.explanation),
          family.length
            ? h('div', { class: 'family', role: 'group', 'aria-label': '단어 가족' },
                ...family.map((l) => h('div', { class: answerIds.has(l.id) ? 'on' : '' },
                  h('small', {}, POS_LABEL[l.pos]), h('b', {}, l.lemma), h('div', { class: 'ko' }, dict.sensesOf(l.id)[0]?.ko ?? ''))))
            : null,
        ),
      );
      if (ok) {
        right++;
        if (!(await save(k))) return;
        const btn = h('button', { class: 'btn primary', onclick: next }, '다음');
        stage.append(btn);
        btn.focus();
      } else {
        // 원인을 골라야 기록된다 (D3: 기록은 나중에 고치지 않으므로 한 번에 저장)
        stage.append(
          h('div', {}, h('strong', {}, '왜 틀렸나요? '), h('span', { class: 'muted small' }, '골라야 다음 문제로')),
          h('div', { class: 'causes' },
            ...CAUSES.map((c) => h('button', { class: 'btn', onclick: async (e) => {
              (e.currentTarget as HTMLButtonElement).disabled = true;
              if (await save(k, c)) next();
            } }, CAUSE_LABEL[c]))),
        );
      }
    };
    const choices = q.choices.map((c, k) =>
      h('button', { class: 'choice', onclick: () => void choose(k) }, h('span', { class: 'letter' }, `(${'ABCD'[k] ?? k + 1})`), c));
    stage.replaceChildren(
      h('p', { class: 'muted small', style: 'margin: 0' }, '빈칸에 알맞은 말을 고르세요'),
      h('p', { class: 'blank-sent' }, before, gap, after),
      h('div', { class: 'choices' }, ...choices),
    );
  };
  show();
}
