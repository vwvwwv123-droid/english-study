// 설정 (F20, D12, D15, D20): 목표 수험표, 하루 목표량, 영어 글씨체(영역별), 동기화. 바꾸는 즉시 저장한다
import { FONT_AREAS, FONTS, fontsOf, fontStack, type FontArea, type FontId, type FontOption } from '../domain/fonts';
import { DAILY_ITEMS, daysUntil } from '../domain/settings';
import { localDay } from '../domain/today';
import type { Settings } from '../domain/types';
import type { AppContext } from './app';
import { openDailySheet } from './daily-sheet';
import { h, iconLink, toast } from './dom';
import { chevron, foldRow, makeFold, oneAtATime, type Fold } from './fold';
import { applyFonts } from './fonts';
import { syncSection } from './sync-section';
import { loadSettings, updateSettings } from './today';

const SCORE_START = 700; // 목표를 아직 안 정했을 때 막대가 서 있는 자리
type Save = (patch: Partial<Settings>) => void;

/** 목표: 노란 수험표. 누르면 아래에 점수 막대와 시험 날짜가 펼쳐진다 */
function goalTicket(s: Settings, save: Save): { fold: Fold; nodes: HTMLElement[] } {
  const big = h('span', { class: 'big' });
  const when = h('span', { class: 'small' });
  const dday = h('span', { class: 'dd' });
  const action = h('span', {});
  const range = h('input', { type: 'range', min: '10', max: '990', step: '5', 'aria-label': '목표 점수' });
  const quick = [600, 700, 800, 900].map((n) => h('button', { type: 'button', onclick: () => setScore(n) }, String(n)));
  const date = h('input', { type: 'date', id: 'target-date' });
  const clear = h('button', { class: 'clear', type: 'button', onclick: () => {
    s.targetScore = s.targetDate = undefined;
    save({ targetScore: undefined, targetDate: undefined });
    paint();
  } }, '목표 비우기');

  const button = h('button', { class: 'ticket', type: 'button' },
    h('span', { class: 'a' },
      h('span', {}, h('span', { class: 'small' }, '토익 목표'), big),
      h('span', { class: 'd' }, when, dday)),
    h('span', { class: 'b' }, action, chevron()));
  const body = h('div', { class: 'fold-body goal-edit' }, range, h('div', { class: 'quick' }, ...quick),
    h('label', { class: 'date', for: 'target-date' }, h('b', {}, '시험 날짜'), date), clear);
  const fold = makeFold('goal-edit', button, body, body);

  const paint = () => {
    const { targetScore, targetDate } = s;
    big.replaceChildren(...(targetScore ? [String(targetScore), h('small', {}, '점')] : [h('small', {}, '아직 안 정했어요')]));
    const left = daysUntil(targetDate, localDay(new Date()));
    when.textContent = targetDate ? `${Number(targetDate.slice(5, 7))}월 ${Number(targetDate.slice(8))}일 시험` : '';
    dday.textContent = left === undefined ? '' : left > 0 ? `D-${left}` : left === 0 ? 'D-day' : '지난 시험';
    action.textContent = !body.hidden ? '다 고쳤어요' : targetScore || targetDate ? '목표 고치기' : '목표 정하기';
    range.value = String(targetScore ?? SCORE_START);
    range.style.setProperty('--p', ((Number(range.value) - 10) / 9.8).toFixed(1) + '%');
    quick.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.textContent) === targetScore)));
    if (date.value !== (targetDate ?? '')) date.value = targetDate ?? '';
    clear.hidden = !targetScore && !targetDate;
  };
  const setScore = (n: number) => {
    s.targetScore = n;
    paint();
    save({ targetScore: n });
  };
  // 미는 동안은 숫자만 바뀌고, 놓으면 저장한다
  range.addEventListener('input', () => {
    s.targetScore = Number(range.value);
    paint();
  });
  range.addEventListener('change', () => setScore(Number(range.value)));
  // 날짜를 자판으로 쓰는 중에는 0002년 같은 값이 잠깐 들어온다. 그런 값은 저장하지 않는다
  date.addEventListener('change', () => {
    if (date.value && date.value < '2000') return;
    s.targetDate = date.value || undefined;
    save({ targetDate: s.targetDate });
    paint();
  });
  const toggle = fold.toggle;
  fold.toggle = (open) => {
    toggle(open);
    paint();
  };
  paint();
  return { fold, nodes: [button, body] };
}

/** 하루 목표량 세 칸. 누르면 숫자를 굴리는 판이 올라온다 */
function dailyTiles(root: HTMLElement, s: Settings, save: Save): HTMLElement {
  const tiles = DAILY_ITEMS.map((it) => {
    const num = h('span', { class: 'n' });
    const btn = h('button', { type: 'button', 'aria-haspopup': 'dialog', onclick: () =>
      openDailySheet(root, { dailyReviews: s.dailyReviews, dailyPassages: s.dailyPassages, dailyPart5: s.dailyPart5 }, it.key, (d) => {
        const changed = DAILY_ITEMS.filter((x) => d[x.key] !== s[x.key]);
        if (!changed.length) return;
        const patch = Object.fromEntries(changed.map((x) => [x.key, d[x.key]])) as Partial<Settings>;
        Object.assign(s, patch);
        for (const t of tiles) t.paint(changed.includes(t.it));
        save(patch);
      }) }, h('b', {}, it.label), num, chevron());
    const paint = (roll: boolean) => {
      num.replaceChildren(h('span', { class: roll ? 'roll' : '' }, String(s[it.key]), h('small', {}, it.unit)));
      btn.setAttribute('aria-label', `${it.label} ${s[it.key]}${it.unit}, 바꾸기`);
    };
    paint(false);
    return { it, btn, paint };
  });
  return h('div', { class: 'daily' }, ...tiles.map((t) => t.btn));
}

/** 영역마다 "이 화면이 이렇게 바뀐다"를 보여 주는 작은 예시 */
function sampleOf(area: FontArea): HTMLElement {
  if (area === 'reading') {
    return h('div', {},
      h('div', { class: 'p-title' }, 'Your order has shipped'),
      h('div', { class: 'p-body' }, 'Thank you for your order. We shipped the items yesterday.'));
  }
  if (area === 'word') {
    return h('div', {}, h('div', { class: 'p-word' }, 'ship'), h('div', { class: 'p-body' }, 'successfully, apologize'));
  }
  return h('div', {},
    h('div', { class: 'p-body' }, 'The campaign was launched _____ last month.'),
    h('div', { class: 'p-choices' }, h('span', {}, '(A) success'), h('span', {}, '(B) successfully')));
}

/** 글씨체 한 줄: 펼치면 예시와 "Aa" 다섯 칸. 고르는 즉시 예시가 그 글씨로 바뀐다 */
function fontRow(area: (typeof FONT_AREAS)[number], chosen: Record<FontArea, FontId>, save: Save): Fold {
  const value = h('span', { class: 'val' });
  const preview = h('div', { class: 'font-preview', 'data-area': area.id },
    h('span', { class: 'cap' }, area.where), sampleOf(area.id));
  const note = h('p', { class: 'note' });
  const show = (f: FontOption) => {
    value.textContent = f.id === 'exam' ? 'Arial' : f.name.split(' Hyper')[0]!;
    value.style.fontFamily = preview.style.fontFamily = fontStack(f.id);
    note.textContent = f.note;
  };
  const options = FONTS.map((f) => {
    const input = h('input', { type: 'radio', name: `font-${area.id}`, value: f.id, id: `font-${area.id}-${f.id}`, 'aria-label': f.name, ...(chosen[area.id] === f.id ? { checked: true } : {}) });
    input.addEventListener('change', () => {
      chosen[area.id] = f.id;
      show(f);
      save({ fonts: { ...chosen } });
    });
    return h('label', { class: 'aa' }, input, h('span', { style: `font-family: ${f.stack}` }, 'Aa'), h('small', {}, f.short));
  });
  show(FONTS.find((f) => f.id === chosen[area.id])!);
  return foldRow(`font-${area.id}`, area.label, value, preview,
    h('div', { class: 'aas', role: 'radiogroup', 'aria-label': area.label + ' 글씨체' }, ...options), note);
}

export async function renderSettings(root: HTMLElement, ctx: AppContext): Promise<void> {
  const s = await loadSettings(ctx);
  const save: Save = (patch) => {
    updateSettings(ctx, patch).then(applyFonts, () => toast('저장하지 못했어요'));
  };
  const goal = goalTicket(s, save);
  const chosen = fontsOf(s);
  const fonts = FONT_AREAS.map((a) => fontRow(a, chosen, save));
  const sync = syncSection(ctx);
  oneAtATime([goal.fold, ...fonts, sync]);
  root.append(
    h('header', { class: 'top' }, iconLink('back', '홈으로', '#/'), h('h1', {}, '설정')),
    h('div', { class: 'settings' },
      ...goal.nodes,
      h('h2', {}, '하루에 이만큼'), dailyTiles(root, s, save),
      h('h2', {}, '영어 글씨체'), h('div', { class: 'folds' }, ...fonts.map((f) => f.el)),
      h('h2', {}, '폰과 PC 맞추기'), h('div', { class: 'folds' }, sync.el),
      h('p', { class: 'muted small' }, '바꾸면 바로 저장돼요.')));
}
