import { POS_LABEL } from '../domain/labels';
import type { UserWord } from '../domain/types';
import { customWord, displayOf, isCustomSaved, isSaved, newestFirst, wordFromSense } from '../domain/wordbook';
import { loadDictionary, loadPassage, loadPassageList } from '../store/content';
import { LOCAL_USER_ID, newId, nowIso } from '../store/user';
import type { AppContext } from './app';
import { h, icon, speak, toast } from './dom';

export async function renderWords(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [dict, metas] = await Promise.all([loadDictionary(), loadPassageList()]);
  let words = newestFirst(await ctx.db.listUserWords(LOCAL_USER_ID));
  const prefill = new URLSearchParams(location.hash.split('?')[1] ?? '').get('add') ?? '';

  const listEl = h('ul', { class: 'words' });
  const countEl = h('span', {});

  const sourceText = async (w: UserWord): Promise<string | null> => {
    if (!w.sourcePassageId || !w.sourceSentenceNo) return null;
    try {
      const p = await loadPassage(w.sourcePassageId);
      return p.sentences.find((s) => s.no === w.sourceSentenceNo)?.text ?? null;
    } catch {
      return null;
    }
  };

  const draw = async () => {
    countEl.textContent = `${words.length}개`;
    if (words.length === 0) {
      listEl.replaceChildren(h('li', { class: 'muted' }, '아직 담은 단어가 없어요. 글을 읽다가 단어를 눌러 「담기」를 해 보세요.'));
      return;
    }
    const items = await Promise.all(words.map(async (w) => {
      const { en, ko } = displayOf(w, dict);
      const src = await sourceText(w);
      const title = metas.find((m) => m.id === w.sourcePassageId)?.title;
      return h('li', {},
        h('div', { class: 'row' },
          h('strong', {}, en),
          h('button', { class: 'btn round', 'aria-label': '발음 듣기', onclick: () => speak(en) }, icon('sound', 20)),
          h('span', { class: 'grow' }),
          h('button', { class: 'btn small danger', onclick: () => void remove(w) }, '삭제'),
        ),
        h('div', { class: 'ko-mean' }, ko),
        src ? h('a', { class: 'ex', href: `#/p/${w.sourcePassageId}` }, `"${src}" — ${title ?? ''}`) : w.customExample ? h('div', {}, h('div', { class: 'ex' }, w.customExample), w.customExampleKo ? h('div', { class: 'muted small' }, w.customExampleKo) : null)
          : h('div', { class: 'muted small' }, w.customText ? '직접 입력' : ''),
      );
    }));
    listEl.replaceChildren(...items);
  };

  const remove = async (w: UserWord) => {
    if (!confirm(`"${displayOf(w, dict).en}"를 단어장에서 지울까요?`)) return;
    await ctx.db.deleteUserWord(w.id);
    words = words.filter((x) => x.id !== w.id);
    await draw();
  };

  const add = async (w: UserWord) => {
    await ctx.db.addUserWord(w);
    words = newestFirst([...words, w]);
    toast('단어장에 담았어요');
    await draw();
  };

  // 직접 입력: 먼저 앱 사전에서 찾고, 없으면 뜻을 직접 적는다 (D8)
  const enInput = h('input', { type: 'text', placeholder: '영어 단어 (예: deadline)', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: prefill });
  const koInput = h('input', { type: 'text', placeholder: '뜻 (사전에 없을 때)' });
  const hint = h('div', { class: 'hint' });
  const updateHint = () => {
    const found = dict.lookup(enInput.value);
    if (!enInput.value.trim() || found.length === 0) {
      hint.replaceChildren(enInput.value.trim() ? h('p', { class: 'muted small' }, '앱 사전에 없어요. 뜻을 적고 「담기」를 누르세요.') : '');
      return;
    }
    hint.replaceChildren(
      h('p', { class: 'muted small' }, '앱 사전에 있어요. 담을 뜻을 고르세요.'),
      ...found.flatMap(({ lexeme, senses }) => senses.map((sn) => {
        const done = isSaved(words, sn.id);
        const b = h('button', { class: 'btn small', onclick: async () => {
          await add(wordFromSense(sn.id, { id: newId(), userId: LOCAL_USER_ID, now: nowIso() }));
          enInput.value = ''; updateHint();
        } }, done ? '담김 ✓' : '담기');
        b.disabled = done;
        return h('div', { class: 'row' }, h('span', { class: 'grow' }, `${lexeme.lemma} (${POS_LABEL[lexeme.pos]}) ${sn.ko}`), b);
      })),
    );
  };
  enInput.addEventListener('input', updateHint);
  const form = h('form', { class: 'add', onsubmit: async (e) => {
    e.preventDefault();
    if (isCustomSaved(words, enInput.value)) { toast('이미 담은 단어예요'); return; }
    const r = customWord(enInput.value, koInput.value, { id: newId(), userId: LOCAL_USER_ID, now: nowIso() });
    if ('error' in r) { toast(r.error); return; }
    await add(r);
    enInput.value = ''; koInput.value = ''; updateHint();
  } }, enInput, koInput, h('button', { class: 'btn primary', type: 'submit' }, '담기'), hint);

  root.append(
    h('header', { class: 'top' }, h('h1', {}, '내 단어장 ', countEl)),
    h('a', { class: 'btn hi big scan-link', href: '#/scan' }, icon('camera'), '단어장 사진으로 담기'),
    h('details', { class: 'add-box', ...(prefill ? { open: true } : {}) }, h('summary', {}, '+ 직접 입력'), form),
    listEl,
  );
  updateHint();
  await draw();
}

