import { GENRE_LABEL, POS_LABEL } from '../domain/labels';
import { segmentSentence } from '../domain/reader';
import type { Sense, Sentence, UserWord } from '../domain/types';
import { isSaved, wordFromSense } from '../domain/wordbook';
import { loadDictionary, loadPassage } from '../store/content';
import { LOCAL_USER_ID, newId, nowIso } from '../store/user';
import { nextStepButton } from './today';
import type { AppContext } from './app';
import { h, icon, iconLink, panel, speak, toast } from './dom';

let showKo = false;

export async function renderReader(root: HTMLElement, ctx: AppContext, passageId: string): Promise<void> {
  const [passage, dict, words] = await Promise.all([
    loadPassage(passageId),
    loadDictionary(),
    ctx.db.listUserWords(LOCAL_USER_ID),
  ]);
  const saved = [...words];
  const startedAt = nowIso();
  let lookups = 0;
  let cur = ''; // 지금 뜻을 보고 있는 단어 자리 (문장 번호:조각 번호)

  const body = h('article', { class: 'passage' + (passage.genre === 'chat' ? ' chat' : '') });
  const drawBody = () => {
    body.classList.toggle('show-ko', showKo);
    body.replaceChildren(...passage.sentences.map((s) => sentenceEl(s)));
  };

  const sentenceEl = (s: Sentence) => {
    const p = h('p', { class: 'sent' });
    for (const [n, seg] of segmentSentence(s).entries()) {
      const at = `${s.no}:${n}`;
      if (!seg.isWord) { p.append(seg.text); continue; }
      const btn = h('button', {
        class: 'w' + (seg.senseId ? ' key' : '') + (seg.senseId && isSaved(saved, seg.senseId) ? ' saved' : '') + (cur === at ? ' cur' : ''),
        onclick: () => {
          body.querySelector('.w.cur')?.classList.remove('cur');
          btn.classList.add('cur');
          cur = at;
          openWord(seg.text, seg.senseId, s);
        },
      }, seg.text);
      p.append(btn);
    }
    const ko = h('span', { class: 'ko' }, s.ko);
    const chunks = s.chunks ? h('span', { class: 'chunks' }, s.chunks.join(' ')) : null;
    return h('div', { class: 'sent-wrap' }, p, ko, chunks);
  };

  const openWord = (text: string, senseId: string | undefined, s: Sentence) => {
    // 누른 기록 (모르는 단어 비율 계산용, 추가만)
    lookups++;
    void ctx.db.addLookup({
      id: newId(), userId: LOCAL_USER_ID, word: text, passageId: passage.id, sentenceNo: s.no, at: nowIso(),
      ...(senseId ? { senseId } : {}),
    }).catch(() => undefined);
    lookup.replaceChildren(wordInfo(text, senseId, s));
    dock.classList.add('looking');
  };

  const saveSense = async (senseId: string, s: Sentence, btn: HTMLButtonElement) => {
    if (isSaved(saved, senseId)) return;
    const w: UserWord = wordFromSense(senseId, { id: newId(), userId: LOCAL_USER_ID, now: nowIso() }, { passageId: passage.id, sentenceNo: s.no });
    try {
      await ctx.db.addUserWord(w);
    } catch {
      toast('저장하지 못했어요');
      return;
    }
    saved.push(w);
    btn.textContent = '담김 ✓';
    btn.disabled = true;
    toast('단어장에 담았어요');
    drawBody();
  };

  const senseRow = (sense: Sense, s: Sentence, here: boolean) => {
    const already = isSaved(saved, sense.id);
    const btn = h('button', { class: 'btn ' + (here ? 'hi' : ''), onclick: (e) => void saveSense(sense.id, s, e.currentTarget as HTMLButtonElement) }, already ? '담김 ✓' : '담기');
    btn.disabled = already;
    return h('li', { class: here ? 'here' : '' },
      h('div', { class: 'grow' },
        here ? h('div', { class: 'small muted' }, '이 문장에서') : null,
        h('div', { class: 'ko-mean' }, sense.ko),
        !here && sense.example ? h('div', { class: 'ex' }, sense.example) : null),
      btn,
    );
  };

  const listen = (text: string) => h('button', { class: 'icon-btn', 'aria-label': '발음 듣기', onclick: () => speak(text) }, icon('sound', 20));

  /** 아래 판에 보여 줄 단어 뜻. 이 문장에서 쓰인 뜻만 바로 보이고, 나머지 뜻은 접어 둔다 */
  const wordInfo = (text: string, senseId: string | undefined, s: Sentence) => {
    const here = senseId ? dict.sense(senseId) : undefined;
    const found = here ? [{ lexeme: dict.lexeme(here.lexemeId)!, senses: dict.sensesOf(here.lexemeId) }] : dict.lookup(text);
    if (found.length === 0 || !found[0]?.lexeme) {
      return h('div', {},
        h('div', { class: 'row' }, h('h2', { class: 'sheet-word' }, text), listen(text)),
        h('p', { class: 'muted' }, '앱 사전에 아직 없는 단어예요.'),
        h('a', { class: 'btn hi', href: `#/words?add=${encodeURIComponent(text)}` }, '직접 입력해서 담기'),
      );
    }
    return h('div', {},
      ...found.map(({ lexeme, senses }) => {
        const main = here ? senses.filter((x) => x.id === senseId) : senses;
        const rest = here ? senses.filter((x) => x.id !== senseId) : [];
        return h('section', {},
          h('div', { class: 'row' },
            h('h2', { class: 'sheet-word' }, lexeme.lemma),
            h('span', { class: 'muted small' }, POS_LABEL[lexeme.pos] + (text.toLowerCase() !== lexeme.lemma ? ` · 글에서는 ${text}` : '')),
            h('span', { class: 'grow' }),
            listen(lexeme.lemma),
          ),
          h('ul', { class: 'senses' }, ...main.map((sn) => senseRow(sn, s, sn.id === senseId))),
          rest.length ? h('details', {}, h('summary', {}, `다른 뜻 ${rest.length}개`), h('ul', { class: 'senses' }, ...rest.map((sn) => senseRow(sn, s, false)))) : null,
        );
      }),
    );
  };

  // 다 읽으면 읽은 기록 한 줄 (오늘 할 일의 "새 글"을 센다)
  const finishBox = h('div', { class: 'finish' });
  const finishBtn = h('button', { class: 'btn hi big', onclick: async () => {
    finishBtn.disabled = true;
    try {
      await ctx.db.addReadingLog({ id: newId(), userId: LOCAL_USER_ID, passageId: passage.id, startedAt, finishedAt: nowIso(), lookups });
    } catch {
      finishBtn.disabled = false;
      toast('저장하지 못했어요');
      return;
    }
    finishBtn.textContent = '읽음 ✓';
    toast('읽은 글로 기록했어요');
    const next = nextStepButton(ctx);
    if (next) finishBox.append(next);
  } }, '다 읽었어요');

  const toggle = h('button', { class: 'btn big', 'aria-pressed': String(showKo), onclick: (e) => {
    showKo = !showKo;
    (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(showKo));
    (e.currentTarget as HTMLElement).textContent = showKo ? '해석 숨기기' : '해석 보기';
    drawBody();
  } }, showKo ? '해석 숨기기' : '해석 보기');

  finishBox.append(toggle, finishBtn);
  const lookup = h('div', { class: 'lookup', 'aria-live': 'polite' },
    h('p', {}, '모르는 단어를 누르면 여기에 뜻이 나와요.'),
    h('p', { class: 'muted small' }, '밑줄은 토익에 자주 나오는 단어예요.'));
  const dock = panel('단어 뜻');
  dock.append(lookup, finishBox);

  root.append(
    h('header', { class: 'top' },
      iconLink('back', '글 목록으로', '#/read'),
      h('span', { class: 'grow' }),
      h('span', { class: 'meta' }, `${GENRE_LABEL[passage.genre]} · ${passage.level} · ${passage.wordCount}단어`),
    ),
    h('h1', { class: 'title' }, passage.title),
    body, dock,
  );
  drawBody();
}
