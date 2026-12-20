import { GENRE_LABEL, POS_LABEL } from '../domain/labels';
import { segmentSentence } from '../domain/reader';
import type { Sense, Sentence, UserWord } from '../domain/types';
import { isSaved, wordFromSense } from '../domain/wordbook';
import { loadDictionary, loadPassage } from '../store/content';
import { LOCAL_USER_ID, newId, nowIso } from '../store/user';
import { nextStepButton } from './today';
import type { AppContext } from './app';
import { h, icon, iconLink, speak, toast } from './dom';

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

  const body = h('article', { class: 'passage' + (passage.genre === 'chat' ? ' chat' : '') });
  const drawBody = () => {
    body.classList.toggle('show-ko', showKo);
    body.replaceChildren(...passage.sentences.map((s) => sentenceEl(s)));
  };

  const sentenceEl = (s: Sentence) => {
    const p = h('p', { class: 'sent' });
    for (const seg of segmentSentence(s)) {
      if (!seg.isWord) { p.append(seg.text); continue; }
      const btn = h('button', {
        class: 'w' + (seg.senseId ? ' key' : '') + (seg.senseId && isSaved(saved, seg.senseId) ? ' saved' : ''),
        onclick: () => void openWord(seg.text, seg.senseId, s),
      }, seg.text);
      p.append(btn);
    }
    const ko = h('span', { class: 'ko' }, s.ko);
    const chunks = s.chunks ? h('span', { class: 'chunks' }, s.chunks.join(' ')) : null;
    return h('div', { class: 'sent-wrap' }, p, ko, chunks);
  };

  const openWord = async (text: string, senseId: string | undefined, s: Sentence) => {
    // 누른 기록 (모르는 단어 비율 계산용, 추가만)
    lookups++;
    void ctx.db.addLookup({
      id: newId(), userId: LOCAL_USER_ID, word: text, passageId: passage.id, sentenceNo: s.no, at: nowIso(),
      ...(senseId ? { senseId } : {}),
    }).catch(() => undefined);
    showSheet(wordSheet(text, senseId, s));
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
    const btn = h('button', { class: 'btn primary', onclick: (e) => void saveSense(sense.id, s, e.currentTarget as HTMLButtonElement) }, already ? '담김 ✓' : '단어장에 담기');
    btn.disabled = already;
    return h('li', { class: here ? 'here' : '' },
      here ? h('span', { class: 'badge' }, '이 문장에서') : null,
      h('div', { class: 'ko-mean' }, sense.ko),
      sense.example ? h('div', { class: 'ex' }, sense.example) : null,
      btn,
    );
  };

  const wordSheet = (text: string, senseId: string | undefined, s: Sentence) => {
    const here = senseId ? dict.sense(senseId) : undefined;
    const found = here ? [{ lexeme: dict.lexeme(here.lexemeId)!, senses: dict.sensesOf(here.lexemeId) }] : dict.lookup(text);
    if (found.length === 0 || !found[0]?.lexeme) {
      return h('div', {},
        h('h2', { class: 'sheet-word' }, text),
        h('p', { class: 'muted' }, '앱 사전에 아직 없는 단어예요.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => speak(text) }, icon('sound', 20), '듣기'),
          h('a', { class: 'btn primary', href: `#/words?add=${encodeURIComponent(text)}` }, '직접 입력해서 담기'),
        ),
      );
    }
    return h('div', {},
      ...found.map(({ lexeme, senses }) =>
        h('section', {},
          h('div', { class: 'row' },
            h('h2', { class: 'sheet-word' }, lexeme.lemma),
            h('span', { class: 'muted small' }, POS_LABEL[lexeme.pos] + (lexeme.ipa ? ' · ' + lexeme.ipa : '') + ' · ' + lexeme.level),
            h('span', { class: 'grow' }),
            h('button', { class: 'btn round', 'aria-label': '발음 듣기', onclick: () => speak(lexeme.lemma) }, icon('sound', 20)),
          ),
          text.toLowerCase() !== lexeme.lemma ? h('p', { class: 'muted' }, `글에서는 "${text}" (기본형 ${lexeme.lemma})`) : null,
          h('ul', { class: 'senses' },
            // 이 문장에서 쓰인 뜻을 맨 위에
            ...[...senses].sort((a, b) => Number(b.id === senseId) - Number(a.id === senseId)).map((sn) => senseRow(sn, s, sn.id === senseId)),
          ),
        ),
      ),
    );
  };

  // 다 읽으면 읽은 기록 한 줄 (오늘 할 일의 "새 글"을 센다)
  const finishBox = h('div', { class: 'row finish' });
  const finishBtn = h('button', { class: 'btn primary', onclick: async () => {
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
  finishBox.append(finishBtn);

  const toggle = h('button', { class: 'btn small', 'aria-pressed': String(showKo), onclick: (e) => {
    showKo = !showKo;
    (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(showKo));
    (e.currentTarget as HTMLElement).textContent = showKo ? '해석 숨기기' : '해석 보기';
    drawBody();
  } }, showKo ? '해석 숨기기' : '해석 보기');

  root.append(
    h('header', { class: 'top' },
      iconLink('back', '글 목록으로', '#/read'),
      h('span', { class: 'grow' }),
      toggle,
    ),
    h('div', { class: 'meta' }, `${GENRE_LABEL[passage.genre]} · ${passage.level} · ${passage.wordCount}단어`),
    h('h1', { class: 'title' }, passage.title),
    body,
    h('p', { class: 'muted small' }, '밑줄 단어 = 토익 핵심 단어 · 다른 단어도 누르면 사전에서 찾아요'),
    finishBox,
  );
  drawBody();
}

function showSheet(content: HTMLElement): void {
  document.querySelector('.sheet-back')?.remove();
  const close = () => back.remove();
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
    h('button', { class: 'icon-btn sheet-close', 'aria-label': '닫기', onclick: close }, icon('close')),
    content,
  );
  const back = h('div', { class: 'sheet-back', onclick: (e) => { if (e.target === back) close(); } }, sheet);
  document.body.append(back);
  const onKey = (e: Event) => { if ((e as KeyboardEvent).key === 'Escape') { close(); document.removeEventListener('keydown', onKey); } };
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close, { once: true });
}

