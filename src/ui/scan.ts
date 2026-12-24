// 사진으로 담기 (설계 D21): 찍기 → 폰 안에서 읽기 → 자신 없는 곳만 확인 → 단어장에 담기
import { turn } from '../domain/scan/image';
import { TINY, UNKNOWN } from '../domain/scan/layout';
import { median } from '../domain/scan/detect';
import type { Field, FieldName, Picture, ScanEntry } from '../domain/scan/types';
import type { ScanRecord, UserWord } from '../domain/types';
import { customWord, displayOf } from '../domain/wordbook';
import { createScanner, type Progress, type ScanDone } from '../scan/client';
import { loadDictionary } from '../store/content';
import { LOCAL_USER_ID, newId, nowIso } from '../store/user';
import type { AppContext } from './app';
import { h, icon, iconLink, panel, setPanel, toast } from './dom';
import { photoView, type Rect } from './scan-view';

const FIELDS: [FieldName, string][] = [['en', '단어'], ['ko', '뜻'], ['example', '예문'], ['exampleKo', '예문 해석']];
const MAX_SIDE = 2560;

interface Item { entry: ScanEntry; on: boolean; checked: boolean; have: boolean }

export async function renderScan(root: HTMLElement, ctx: AppContext): Promise<void> {
  const [dict, saved] = await Promise.all([loadDictionary(), ctx.db.listUserWords(LOCAL_USER_ID)]);
  const have = new Set(saved.map((w) => displayOf(w, dict).en.toLowerCase()));
  const scanner = createScanner();
  // 다른 화면으로 가면 읽기를 멈추고 메모리를 비운다
  addEventListener('hashchange', () => scanner.close(), { once: true });

  const stage = h('section', { class: 'scan' });
  const dock = panel('사진으로 담기');
  root.append(h('header', { class: 'top' }, iconLink('back', '단어장으로', '#/words'), h('h1', {}, '사진으로 담기')), stage, dock);
  const keep = h('input', { type: 'checkbox' });

  const picker = (label: string, cls: string, camera: boolean) => {
    const input = h('input', { type: 'file', accept: 'image/*', class: 'file', ...(camera ? { capture: 'environment' } : {}) });
    input.addEventListener('change', () => { const f = input.files?.[0]; if (f) void read(f); });
    return h('label', { class: 'btn big ' + cls }, input, camera ? icon('camera') : null, label);
  };

  async function start(message?: string): Promise<void> {
    const scans = (await ctx.db.listScans(LOCAL_USER_ID)).sort((a, b) => b.at.localeCompare(a.at));
    stage.className = 'scan';
    stage.replaceChildren(
      message ? h('p', { class: 'errors', role: 'alert' }, message) : '',
      h('h2', {}, '단어장이나 필기를 찍으면 단어·뜻·예문을 찾아요'),
      h('ul', { class: 'tips' },
        h('li', {}, '한 쪽씩, 글자가 화면에 꽉 차게'),
        h('li', {}, '빛이 번들거리면 살짝 비켜서'),
        h('li', {}, '기울거나 옆으로 돌아간 사진은 알아서 맞춰요')),
      h('p', { class: 'muted small' }, '사진은 폰 안에서만 읽고 밖으로 보내지 않아요. 처음 한 번은 인식 파일(약 41MB)을 받으니 와이파이에서 해 주세요.'),
      scans.length ? h('details', { class: 'add-box' }, h('summary', {}, `지난 사진 기록 ${scans.length}개`), ...scans.map(pastScan)) : '',
    );
    setPanel(dock, h('label', { class: 'keep' }, keep, '사진도 이 폰에 남기기'), picker('사진 찍기', 'hi', true), picker('앨범에서 고르기', '', false));
  }

  /** 지난 기록: 읽은 그대로와 내가 고친 것 */
  function pastScan(s: ScanRecord): HTMLElement {
    const box = h('details', { class: 'past' },
      h('summary', {}, `${new Date(s.at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} · ${s.added}개 담음 · ${s.edits.length}곳 고침`),
      ...s.edits.map((e) => h('p', {}, h('del', {}, e.raw || '(빈칸)'), ' → ', h('b', {}, e.final || '(빈칸)'))),
      h('details', {}, h('summary', { class: 'small' }, '읽은 그대로 보기'), h('pre', {}, s.rawLines.join('\n'))),
      h('button', { class: 'btn small danger', onclick: async () => {
        if (!confirm('이 사진 기록을 지울까요? 담은 단어는 그대로 남아요.')) return;
        await ctx.db.deleteScan(s.id);
        box.remove();
      } }, '기록 지우기'));
    const photo = s.photo;
    if (photo) box.addEventListener('toggle', () => {
      const url = URL.createObjectURL(photo);
      const img = h('img', { src: url, alt: '남겨 둔 사진' });
      img.onload = () => URL.revokeObjectURL(url);
      box.querySelector('summary')!.after(img);
    }, { once: true });
    return box;
  }

  async function read(file: File): Promise<void> {
    const label = h('p', { role: 'status' }, '사진을 여는 중…');
    const bar = h('i', { style: 'width: 0%' });
    stage.replaceChildren(h('div', { class: 'reading' }, label, h('div', { class: 'progress', 'aria-hidden': 'true' }, bar)));
    setPanel(dock, h('a', { class: 'btn big', href: '#/words' }, '그만하기'));
    const show = (p: Progress) => {
      label.textContent = p.step === 'load' ? `인식 파일 준비 중… ${Math.round(p.done)} / ${Math.round(p.total)}MB` : p.done === 0 ? '글자 자리를 찾는 중…' : `글자를 읽는 중… ${p.done} / ${p.total}줄`;
      bar.style.width = `${(p.done / p.total) * 100}%`;
    };
    try {
      const pic = await openPhoto(file);
      const result = await scanner.scan(pic, true, show);
      if (!stage.isConnected) return;
      review(file, turn(pic, result.turned), result);
    } catch (e) {
      if (stage.isConnected) await start(`사진을 읽지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function review(file: File, pic: Picture, result: ScanDone): void {
    if (result.entries.length === 0) {
      void start(result.rawLines.length === 0 ? '사진에서 글자를 찾지 못했어요. 더 가까이서 다시 찍어 주세요.' : '글자는 읽었지만 영어 단어와 뜻을 짝짓지 못했어요. 단어와 뜻이 함께 보이게 찍어 주세요.');
      return;
    }
    const rawLines = [...result.rawLines];
    const toItem = (entry: ScanEntry): Item => {
      const already = have.has(entry.en.text.toLowerCase());
      return { entry, have: already, checked: false, on: !already && !doubtful(entry) };
    };
    const items = result.entries.map(toItem);
    let open = -1;
    let onlyMarked = false;

    const view = photoView((i) => select(i));
    view.setPicture(pic);
    const list = h('ul', { class: 'found' });
    let enhancedShown = false;
    const swap = h('button', { class: 'btn small', 'aria-pressed': 'false', onclick: () => {
      enhancedShown = !enhancedShown;
      view.setPicture(enhancedShown ? result.enhanced : pic);
      swap.setAttribute('aria-pressed', String(enhancedShown));
      swap.textContent = enhancedShown ? '원래 사진' : '또렷하게';
    } }, '또렷하게');
    const again = h('button', { class: 'btn small', onclick: () => pickMode(!again.classList.contains('primary')) }, '골라서 다시 읽기');
    const note = h('p', { class: 'muted small', role: 'status' });
    const tiny = median(items.flatMap((i) => i.entry.en.boxes.map((b) => b.h))) < TINY;
    const marked = items.filter((i) => i.entry.highlighted).length;
    stage.className = 'scan reviewing';
    stage.replaceChildren(
      h('div', { class: 'photo-side' }, view.el, h('div', { class: 'row' }, swap, again, h('button', { class: 'btn small', onclick: () => view.focus([]) }, '전체 보기')), note),
      h('div', { class: 'list-side' },
        tiny ? h('p', { class: 'errors' }, '글자가 작게 찍혀서 틀린 곳이 많을 수 있어요. 더 가까이서 찍으면 훨씬 정확해요.') : null,
        marked > 0 && marked < items.length ? h('button', { class: 'chip', onclick: (e) => {
          onlyMarked = !onlyMarked;
          (e.currentTarget as HTMLElement).classList.toggle('on', onlyMarked);
          for (const i of items) i.on = !i.have && (!doubtful(i.entry) || i.checked) && (!onlyMarked || i.entry.highlighted);
          draw();
        } }, `형광펜 친 단어만 (${marked})`) : null,
        list,
        result.unused.length ? h('details', { class: 'add-box' }, h('summary', {}, `넣지 않은 줄 ${result.unused.length}개`), h('pre', {}, result.unused.join('\n'))) : null),
    );

    const needs = (i: Item) => !i.checked && !i.have && doubtful(i.entry);
    const marks = () => view.setMarks(items.map((i, k) => ({ boxes: boxesOf(i.entry), doubt: needs(i), on: k === open })));

    function select(k: number, scroll = true): void {
      open = k;
      draw();
      view.focus(k < 0 ? [] : boxesOf(items[k]!.entry));
      if (scroll) list.children[k]?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    function nextDoubt(): void {
      const k = items.findIndex((i, n) => n > open && needs(i));
      select(k >= 0 ? k : items.findIndex(needs));
    }

    function drawDock(): void {
      const left = items.filter(needs).length, n = items.filter((i) => i.on).length;
      const save = h('button', { class: 'btn big ' + (left ? '' : 'hi'), onclick: () => void saveAll() }, `${n}개 담기`);
      save.disabled = n === 0;
      setPanel(dock, h('div', { class: 'scan-act' }, left ? h('button', { class: 'btn big hi', onclick: nextDoubt }, `확인할 단어 ${left}개`) : null, save));
    }

    function draw(): void {
      list.replaceChildren(...items.map((it, k) => card(it, k)));
      marks();
      drawDock();
    }

    function card(it: Item, k: number): HTMLElement {
      const e = it.entry;
      const box = h('input', { type: 'checkbox', 'aria-label': `${e.en.text} 담기` });
      box.checked = it.on;
      box.addEventListener('change', () => { it.on = box.checked; if (it.on) it.checked = true; draw(); });
      const head = h('div', { class: 'found-row' },
        h('label', { class: 'tick' }, box),
        h('button', { class: 'found-main', 'aria-expanded': String(k === open), onclick: () => select(k === open ? -1 : k, false) },
          h('strong', {}, e.en.text || '(단어 없음)'), h('span', {}, e.ko.text || '(뜻 없음)')),
        it.have ? h('span', { class: 'tag' }, '이미 있음') : needs(it) ? h('span', { class: 'tag doubt' }, '확인') : null);
      if (k !== open) return h('li', {}, head);
      return h('li', { class: 'on' }, head, h('div', { class: 'found-edit' },
        ...FIELDS.map(([name, label]) => editor(it, name, label)),
        h('div', { class: 'row' },
          h('button', { class: 'btn small danger', onclick: () => { items.splice(k, 1); select(-1, false); } }, '빼기'),
          h('span', { class: 'grow' }),
          h('button', { class: 'btn small primary', onclick: () => {
            const err = problem(it);
            if (err) { toast(err); return; }
            it.checked = true;
            it.on = true;
            if (items.some(needs)) nextDoubt(); else select(-1, false);
          } }, '이대로 맞아요'))));
    }

    function editor(it: Item, name: FieldName, label: string): HTMLElement {
      const f = it.entry[name];
      const input = h('textarea', { rows: '1', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', lang: name === 'en' || name === 'example' ? 'en' : 'ko' });
      input.value = f.text;
      input.addEventListener('input', () => { f.text = input.value.replace(/\n/g, ' '); });
      const pick = (c: string) => { f.text = c; input.value = c; };
      const doubt = f.uncertain && !it.checked;
      return h('div', { class: 'scan-field' + (doubt ? ' doubt' : '') },
        h('label', {}, h('span', {}, label), input),
        doubt && f.candidates.length ? h('div', { class: 'row' }, h('span', { class: 'muted small' }, '혹시'), ...f.candidates.map((c) => h('button', { class: 'chip', onclick: () => pick(c) }, c))) : null);
    }

    // 네모로 고른 곳만 다시 읽기
    function pickMode(on: boolean): void {
      again.classList.toggle('primary', on);
      note.textContent = on ? '사진에서 다시 읽을 곳을 손가락으로 끌어 네모를 그려 주세요.' : '';
      view.pick(on, (r) => void reread(r));
    }
    async function reread(r: Rect): Promise<void> {
      note.textContent = '고른 곳을 다시 읽는 중…';
      again.disabled = true;
      try {
        const part = cut(pic, r);
        const got = await scanner.scan(part, false, () => undefined);
        if (!stage.isConnected) return;
        const lines = got.rawLines.filter((l) => l.trim());
        pickMode(false);
        if (lines.length === 0) { note.textContent = '글자를 찾지 못했어요. 조금 더 넓게 골라 보세요.'; return; }
        rawLines.push('(다시 읽음)', ...lines);
        const text = lines.join(' ');
        const target = open >= 0 ? items[open] : undefined;
        const choices: HTMLElement[] = target ? FIELDS.map(([name, label]) => h('button', { class: 'chip', onclick: () => {
          target.entry[name].text = text;
          note.replaceChildren();
          draw();
        } }, `${label}에 넣기`)) : [];
        // 단어와 뜻이 함께 있으면 새 단어로도 넣을 수 있다
        const fresh = got.entries.map((e) => moveBy(e, r));
        if (fresh.length) choices.push(h('button', { class: 'chip', onclick: () => {
          items.push(...fresh.map(toItem));
          note.replaceChildren();
          select(items.length - fresh.length);
        } }, `새 단어 ${fresh.length}개로 넣기`));
        note.replaceChildren(h('b', {}, text), ' ', ...(choices.length ? choices : [document.createTextNode('아래에서 단어를 먼저 고르면 그 칸에 넣을 수 있어요.')]));
      } catch (e) {
        pickMode(false);
        note.textContent = '다시 읽지 못했어요: ' + (e instanceof Error ? e.message : String(e));
      } finally {
        again.disabled = false;
      }
    }

    async function saveAll(): Promise<void> {
      const chosen = items.filter((i) => i.on);
      const bad = chosen.find((i) => problem(i));
      if (bad) { select(items.indexOf(bad)); toast(problem(bad)!); return; }
      const now = nowIso();
      const words: UserWord[] = [];
      const edits: ScanRecord['edits'] = [];
      const seen = new Set<string>();
      for (const { entry: e } of chosen) {
        const key = e.en.text.trim().toLowerCase();
        if (seen.has(key)) continue; // 한 사진에 같은 단어가 두 번
        seen.add(key);
        const w = customWord(e.en.text, e.ko.text, { id: newId(), userId: LOCAL_USER_ID, now }, { en: e.example.text, ko: e.exampleKo.text });
        if ('error' in w) continue; // problem()에서 이미 걸렀다
        words.push(w);
        for (const [name] of FIELDS) if (e[name].text.trim() !== e[name].raw) edits.push({ raw: e[name].raw, final: e[name].text.trim() });
      }
      try {
        await ctx.db.addScan({ id: newId(), userId: LOCAL_USER_ID, at: now, rawLines, edits, added: words.length, ...(keep.checked ? { photo: file } : {}) }, words);
      } catch {
        toast('저장하지 못했어요');
        return;
      }
      toast(`${words.length}개를 단어장에 담았어요`);
      ctx.go('#/words');
    }
    draw();
  }

  await start();
}

/** 단어나 뜻이 불확실하면 확인을 받는다. 예문만 불확실해도 노란 표시는 하고 확인도 받는다 */
const doubtful = (e: ScanEntry): boolean => FIELDS.some(([n]) => e[n].uncertain);
const boxesOf = (e: ScanEntry) => FIELDS.flatMap(([n]) => e[n].boxes);

/** 담을 수 없는 이유. 없으면 undefined */
function problem(i: Item): string | undefined {
  const e = i.entry;
  if (FIELDS.some(([n]) => e[n].text.includes(UNKNOWN))) return `${UNKNOWN}로 표시된 글자를 고쳐 주세요`;
  const w = customWord(e.en.text, e.ko.text, { id: '', userId: '', now: '' });
  return 'error' in w ? w.error : undefined;
}

/** 사진 파일 → 그림. 폰이 적어 둔 회전 정보(EXIF)를 따르고, 너무 크면 줄인다 */
async function openPhoto(file: File): Promise<Picture> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('열 수 없는 사진 형식이에요');
  }
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = h('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  return { data: d.data, width: d.width, height: d.height };
}

function cut(p: Picture, r: Rect): Picture {
  const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
  const w = Math.min(p.width - x0, Math.ceil(r.w)), ht = Math.min(p.height - y0, Math.ceil(r.h));
  const data = new Uint8ClampedArray(w * ht * 4);
  for (let y = 0; y < ht; y++) data.set(p.data.subarray(((y0 + y) * p.width + x0) * 4, ((y0 + y) * p.width + x0 + w) * 4), y * w * 4);
  return { data, width: w, height: ht };
}

/** 잘라 읽은 자리를 전체 사진의 자리로 */
function moveBy(e: ScanEntry, r: Rect): ScanEntry {
  const move = (f: Field): Field => ({ ...f, boxes: f.boxes.map((b) => ({ ...b, cx: b.cx + r.x, cy: b.cy + r.y })) });
  return { ...e, en: move(e.en), ko: move(e.ko), example: move(e.example), exampleKo: move(e.exampleKo) };
}
