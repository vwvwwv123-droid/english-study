// 복습 화면 (M3, F5·F6). 퀴즈로 먼저 떠올리게 하고, 맞히면 얼마나 잘 기억났는지 고른다.
import { intervalLabel, preview } from '../domain/fsrs';
import { blankFromExample, blankQuiz, checkBlank, meaningQuiz, pickQuizType, type Quiz } from '../domain/quiz';
import { applyRating, cardIdOf, cardsToCreate, dueCards, memoryOf, reviewLogOf } from '../domain/review';
import type { Card, Rating, Sentence, UserWord } from '../domain/types';
import { displayOf } from '../domain/wordbook';
import { loadDictionary, loadPassage } from '../store/content';
import { LOCAL_USER_ID, newId, nowIso } from '../store/user';
import type { AppContext } from './app';
import { h, icon, iconLink, markOptions, optRow, panel, setPanel, speak, toast } from './dom';
import { loadToday, nextStepButton } from './today';

const RATING_LABEL: Record<Rating, string> = { 1: '몰랐어요', 2: '겨우 맞혔어요', 3: '알고 있었어요', 4: '너무 쉬워요' };

/** 카드가 없는 단어에 카드를 만들어 저장하고, 전체 카드를 돌려준다 */
export async function loadCards(ctx: AppContext, words: UserWord[]): Promise<Card[]> {
  const cards = await ctx.db.listCards(LOCAL_USER_ID);
  const made = cardsToCreate(words, cards, cardIdOf, nowIso());
  await ctx.db.addCards(made);
  return [...cards, ...made];
}

export async function renderReview(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [dict, words, today] = await Promise.all([loadDictionary(), ctx.db.listUserWords(LOCAL_USER_ID), loadToday(ctx)]);
  const cards = await loadCards(ctx, words);
  // 하루 목표량(설정)에서 오늘 한 수를 뺀 만큼만
  const queue = dueCards(cards, new Date(), today.reviewLimit);
  const wordById = new Map(words.map((w) => [w.id, w]));
  const others = [...dict.allSenses().map((s) => s.ko), ...words.flatMap((w) => (w.customKo ? [w.customKo] : []))];

  const progress = h('span', { class: 'muted num small' });
  const bar = h('i', { style: 'width: 0%' });
  const stage = h('section', { class: 'quiz' });
  const dock = panel('답 고르기');
  root.append(h('header', { class: 'top' }, iconLink('close', '그만하기', '#/'), h('div', { class: 'progress', 'aria-hidden': 'true' }, bar), progress), stage, dock);

  if (queue.length === 0) {
    const next = cards.map((c) => c.due).sort()[0];
    stage.append(
      h('p', {}, words.length === 0 ? '아직 담은 단어가 없어요. 글을 읽다가 단어를 담아 보세요.'
        : today.reviewLimit === 0 ? `오늘 목표량(${today.settings.dailyReviews}장)을 다 했어요.` : '지금 복습할 단어가 없어요.'),
      ...(next ? [h('p', { class: 'muted' }, '다음 복습: ' + new Date(next).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }))] : []),
    );
    setPanel(dock, nextStepButton(ctx) ?? h('a', { class: 'btn hi big', href: '#/' }, '홈으로'));
    return;
  }

  const sentenceOf = async (w: UserWord): Promise<Sentence | undefined> => {
    if (!w.sourcePassageId || !w.sourceSentenceNo) return undefined;
    try {
      return (await loadPassage(w.sourcePassageId)).sentences.find((s) => s.no === w.sourceSentenceNo);
    } catch {
      return undefined;
    }
  };

  let i = 0;
  let done = 0;
  const show = async () => {
    progress.textContent = `${Math.min(i + 1, queue.length)} / ${queue.length}`;
    bar.style.width = `${Math.round((i / Math.max(1, queue.length)) * 100)}%`;
    const card = queue[i];
    if (!card) {
      stage.replaceChildren(
        h('h2', {}, '오늘 복습 끝'),
        h('p', {}, `${done}개 복습했어요. 틀린 단어는 10분 뒤에 다시 나와요.`),
      );
      setPanel(dock, nextStepButton(ctx) ?? h('a', { class: 'btn hi big', href: '#/' }, '홈으로'));
      return;
    }
    const w = wordById.get(card.userWordId);
    if (!w) { i++; await show(); return; }
    const { en, ko } = displayOf(w, dict);
    const sent = await sentenceOf(w);
    const blank = sent && w.senseId ? blankQuiz(sent, w.senseId) : w.customExample ? blankFromExample(w.customExample, en) : undefined;
    const srcText = sent?.text ?? w.customExample;
    const quiz: Quiz = pickQuizType(card, !!blank) === 'blank' && blank ? blank : meaningQuiz(ko, others);
    const started = performance.now();

    /** rows: 뜻 고르기였으면 채점된 보기 줄 */
    const after = (correct: boolean, rows: HTMLButtonElement[] = []) => {
      const ms = performance.now() - started;
      const p = preview(memoryOf(card), new Date());
      const rate = async (r: Rating) => {
        const now = new Date();
        const next = applyRating(card, r, now);
        try {
          await ctx.db.saveReview(next, reviewLogOf(card, r, quiz.type, ms, now, newId()));
        } catch {
          toast('저장하지 못했어요');
          return;
        }
        done++;
        i++;
        await show();
      };
      stage.append(
        h('div', { class: 'explain', role: 'status' },
          h('div', { class: 'verdict ' + (correct ? 'ok' : 'no') }, correct ? '맞았어요' : '아쉬워요'),
          h('div', { class: 'row' }, h('strong', { class: 'en' }, en), h('span', {}, ko)),
        ),
      );
      // 틀리면 몰랐어요로 기록. 맞히면 얼마나 잘 기억났는지 고른다
      if (correct) {
        setPanel(dock, h('p', { class: 'ask' }, '얼마나 잘 기억났어요?'),
          ...([2, 3, 4] as const).map((r, n) => optRow(n + 1, RATING_LABEL[r], () => void rate(r), { cls: 'rate', note: intervalLabel(p[r].days) })));
      } else {
        setPanel(dock, ...rows, h('button', { class: 'btn hi big rate', onclick: () => void rate(1) }, `${intervalLabel(p[1].days)}에 다시 보기`));
      }
    };

    if (quiz.type === 'meaning') {
      const choices: HTMLButtonElement[] = quiz.choices.map((c, k) => optRow(k + 1, c, () => {
        markOptions(choices, quiz.answer, k);
        after(k === quiz.answer, choices);
      }, { cls: 'choice' }));
      stage.replaceChildren(
        h('div', { class: 'row' }, h('h2', { class: 'q-word' }, en), h('button', { class: 'btn round', 'aria-label': '발음 듣기', onclick: () => speak(en) }, icon('sound', 20))),
        // 담을 때의 문장에서 이 단어 자리만 형광펜
        ...(blank ? [h('p', { class: 'src-sent' }, blank.before, h('mark', {}, blank.answer), blank.after)] : srcText ? [h('p', { class: 'src-sent' }, srcText)] : []),
      );
      setPanel(dock, h('p', { class: 'ask' }, srcText ? '여기서 무슨 뜻일까요?' : '무슨 뜻일까요?'), ...choices);
      window.scrollTo(0, 0);
    } else {
      const input = h('input', { type: 'text', 'aria-label': '빈칸에 들어갈 단어', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
      const submit = h('button', { class: 'btn primary', type: 'submit' }, '확인');
      const form = h('form', { class: 'blank-form', onsubmit: (e) => {
        e.preventDefault();
        if (input.disabled) return;
        input.disabled = true; submit.disabled = true;
        const ok = checkBlank(quiz, input.value);
        if (!ok) stage.append(h('p', {}, '정답: ', h('strong', {}, quiz.answer)));
        after(ok);
      } }, input, submit);
      // 직접 쓰는 문제는 자판이 올라오므로 판을 비우고 문장 바로 아래에 칸을 둔다
      dock.replaceChildren();
      stage.replaceChildren(
        h('p', { class: 'muted' }, `빈칸에 들어갈 단어를 쓰세요 (뜻: ${ko})`),
        h('p', { class: 'blank-sent src-sent' }, quiz.before, h('span', { class: 'gap' }, '_____'), quiz.after),
        form,
      );
      input.focus();
    }
  };
  await show();
}
