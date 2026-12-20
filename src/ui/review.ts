// 복습 화면 (M3, F5·F6). 퀴즈로 먼저 떠올리게 하고, 맞히면 어려움/알아요/쉬움을 고른다.
import { intervalLabel, preview } from '../domain/fsrs';
import { blankQuiz, checkBlank, meaningQuiz, pickQuizType, type Quiz } from '../domain/quiz';
import { applyRating, cardIdOf, cardsToCreate, dueCards, memoryOf, reviewLogOf } from '../domain/review';
import type { Card, Rating, Sentence, UserWord } from '../domain/types';
import { displayOf } from '../domain/wordbook';
import { loadDictionary, loadPassage } from '../store/content';
import { LOCAL_USER_ID, newId, nowIso } from '../store/user';
import type { AppContext } from './app';
import { h, icon, iconLink, speak, toast } from './dom';
import { loadToday, nextStepButton } from './today';

const RATING_LABEL: Record<Rating, string> = { 1: '몰라요', 2: '어려움', 3: '알아요', 4: '쉬움' };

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
  root.append(h('header', { class: 'top' }, iconLink('close', '그만하기', '#/'), h('div', { class: 'progress', 'aria-hidden': 'true' }, bar), progress), stage);

  if (queue.length === 0) {
    const next = cards.map((c) => c.due).sort()[0];
    stage.append(
      h('p', {}, words.length === 0 ? '아직 담은 단어가 없어요. 글을 읽다가 단어를 담아 보세요.'
        : today.reviewLimit === 0 ? `오늘 목표량(${today.settings.dailyReviews}장)을 다 했어요.` : '지금 복습할 단어가 없어요.'),
      ...(next ? [h('p', { class: 'muted' }, '다음 복습: ' + new Date(next).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }))] : []),
      nextStepButton(ctx) ?? '',
    );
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
        h('h2', {}, '오늘 복습 끝 🎉'),
        h('p', {}, `${done}개 복습했어요. 몰라요를 누른 단어는 10분 뒤에 다시 나와요.`),
        nextStepButton(ctx) ?? h('a', { class: 'btn primary', href: '#/' }, '홈으로'),
      );
      return;
    }
    const w = wordById.get(card.userWordId);
    if (!w) { i++; await show(); return; }
    const { en, ko } = displayOf(w, dict);
    const sent = await sentenceOf(w);
    const blank = sent && w.senseId ? blankQuiz(sent, w.senseId) : undefined;
    const quiz: Quiz = pickQuizType(card, !!blank) === 'blank' && blank ? blank : meaningQuiz(ko, others);
    const started = performance.now();

    const after = (correct: boolean) => {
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
      const btn = (r: Rating, primary = false) =>
        h('button', { class: 'rate' + (primary ? ' primary' : ''), onclick: () => void rate(r) },
          h('strong', {}, RATING_LABEL[r]), h('span', { class: 'small' }, intervalLabel(p[r].days)));
      stage.append(
        h('div', { class: 'feedback ' + (correct ? 'ok' : 'no') },
          h('div', { class: 'row' }, h('strong', {}, correct ? '정답!' : '아쉬워요'), h('span', { class: 'muted small' }, correct ? '얼마나 쉽게 떠올렸나요?' : '10분 뒤에 다시 나와요')),
          h('div', { class: 'row' }, h('strong', { class: 'en' }, en), h('span', {}, ko), h('span', { class: 'grow' }), h('button', { class: 'btn round', 'aria-label': '발음 듣기', onclick: () => speak(en) }, icon('sound', 20))),
          sent ? h('div', { class: 'ex' }, sent.text) : null,
        ),
        // 틀리면 몰라요로 기록. 맞히면 얼마나 쉽게 떠올렸는지 고른다
        h('div', { class: 'rates' }, ...(correct ? [btn(2), btn(3, true), btn(4)] : [btn(1, true)])),
      );
    };

    if (quiz.type === 'meaning') {
      const choices = quiz.choices.map((c, k) =>
        h('button', { class: 'choice', onclick: () => {
          for (const b of choices) b.disabled = true;
          choices[quiz.answer]!.classList.add('right');
          if (k !== quiz.answer) choices[k]!.classList.add('wrong');
          after(k === quiz.answer);
        } }, c));
      stage.replaceChildren(
        h('p', { class: 'muted' }, '뜻을 고르세요'),
        h('div', { class: 'row' }, h('h2', { class: 'q-word' }, en), h('button', { class: 'btn round', 'aria-label': '발음 듣기', onclick: () => speak(en) }, icon('sound', 20))),
        ...(sent ? [h('p', { class: 'src-sent' }, sent.text)] : []),
        h('div', { class: 'choices' }, ...choices),
      );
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
