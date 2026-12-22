// Part 5: 품사 자리 훈련 (F12), 문법 강의 문제 (F18) + 틀리면 원인 고르기 (F13)
import { CAUSE_LABEL, POS_LABEL } from '../domain/labels';
import { attemptOf, lessonQuestions, pickQuestions, wrongNote } from '../domain/part5';
import type { Question, WrongCause } from '../domain/types';
import { loadDictionary, loadPart5 } from '../store/content';
import { LOCAL_USER_ID, newId } from '../store/user';
import type { AppContext } from './app';
import { h, iconLink, markOptions, optRow, panel, setPanel, toast } from './dom';
import { loadToday, nextStepButton } from './today';

const CAUSES = Object.keys(CAUSE_LABEL) as WrongCause[];

export async function renderPart5(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [part5, dict, attempts, today] = await Promise.all([loadPart5(), loadDictionary(), ctx.db.listAttempts(LOCAL_USER_ID), loadToday(ctx)]);
  const cause = ctx.query.get('cause') as WrongCause | null;
  const lesson = part5.lessons.find((l) => String(l.no) === ctx.query.get('lesson'));
  const back = lesson ? '#/grammar' : '#/';
  const queue: Question[] = lesson
    ? pickQuestions(lessonQuestions(part5.questions, lesson.no), attempts, Infinity)
    : cause && cause in CAUSE_LABEL
    ? wrongNote(part5.questions, attempts)[cause]
    : pickQuestions(part5.questions, attempts, ctx.query.has('today') ? today.part5Left : today.settings.dailyPart5 || 10);
  const points = new Map(part5.examPoints.map((e) => [e.id, e]));

  const progress = h('span', { class: 'muted num small' });
  const stage = h('section', { class: 'quiz part5' });
  const dock = panel('답 고르기');
  root.append(
    h('header', { class: 'top' }, iconLink('close', '그만하기', back), h('h1', {}, lesson ? `${lesson.no}강 ${lesson.title}` : cause ? '오답 다시 풀기' : 'Part 5'), progress),
    stage, dock,
  );
  if (queue.length === 0) {
    stage.append(h('p', {}, cause ? '이 원인으로 틀린 문제가 없어요.' : '오늘 Part 5 목표를 다 풀었어요.'));
    setPanel(dock, nextStepButton(ctx) ?? h('a', { class: 'btn hi big', href: '#/' }, '홈으로'));
    return;
  }

  let i = 0;
  let right = 0;
  const show = () => {
    const q = queue[i];
    progress.textContent = `${Math.min(i + 1, queue.length)} / ${queue.length}`;
    if (!q) {
      stage.replaceChildren(h('h2', {}, `${queue.length}문제 중 ${right}개 맞혔어요`));
      setPanel(dock,
        lesson ? h('a', { class: 'btn hi big', href: back }, '다른 강의 고르기') : nextStepButton(ctx) ?? h('a', { class: 'btn hi big', href: '#/' }, '홈으로'),
        h('a', { class: 'btn big', href: '#/wrong' }, '틀린 문제 보기'),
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
      markOptions(choices, q.answer, k);
      const ok = k === q.answer;
      gap.textContent = q.choices[q.answer]!;
      gap.classList.add('done');
      const lessonNo = 'lessonNo' in q.target ? q.target.lessonNo : undefined;
      const rule = part5.lessons.find((l) => l.no === lessonNo);
      const ep = 'examPointId' in q.target ? points.get(q.target.examPointId) : undefined;
      const family = ep ? dict.familyOf(ep.lexemeId) : [];
      // care처럼 명사·동사 모양이 같으면 둘 다 찾아진다. 해설에 적힌 품사만 형광펜으로 표시한다
      const found = dict.lookup(q.choices[q.answer]!).map((x) => x.lexeme);
      const byPos = found.filter((l) => q.explanation.includes(POS_LABEL[l.pos]));
      const answerIds = new Set((found.length > 1 && byPos.length ? byPos : found).map((l) => l.id));
      stage.append(
        h('section', { class: 'explain' },
          h('div', { class: 'verdict ' + (ok ? 'ok' : 'no') }, ok ? '맞았어요' : '아쉬워요'),
          ok ? null : h('div', { class: 'muted' }, `내가 고른 답: ${q.choices[k]!}`),
          h('div', {}, q.explanation),
          q.ko ? h('div', { class: 'muted' }, q.ko) : null,
          rule ? h('div', { class: 'lesson-rule' }, h('b', {}, `${rule.no}강 `), rule.rule) : null,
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
        const btn = h('button', { class: 'btn hi big', onclick: next }, '다음 문제');
        setPanel(dock, ...choices, btn);
        btn.focus({ preventScroll: true });
      } else {
        // 원인을 골라야 기록된다 (D3: 기록은 나중에 고치지 않으므로 한 번에 저장)
        const causes = CAUSES.map((c, n) => optRow(n + 1, CAUSE_LABEL[c], () => {
          for (const b of causes) b.disabled = true;
          void save(k, c).then((saved) => {
            if (saved) next();
            else for (const b of causes) b.disabled = false;
          });
        }));
        setPanel(dock, h('p', { class: 'ask' }, '왜 틀린 것 같아요? 고르면 다음 문제로 가요'), ...causes);
      }
    };
    const choices: HTMLButtonElement[] = q.choices.map((c, k) => optRow('ABCD'[k] ?? k + 1, c, () => void choose(k), { cls: 'choice question' }));
    stage.replaceChildren(h('p', { class: 'blank-sent' }, before, gap, after));
    setPanel(dock, h('p', { class: 'ask' }, '빈칸에 들어갈 말은?'), ...choices);
    window.scrollTo(0, 0);
  };
  show();
}
