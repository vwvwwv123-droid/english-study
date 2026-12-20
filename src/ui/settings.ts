// 설정 (F20, D12, D15): 목표 점수·시험 날짜·하루 목표량, 영어 글씨체(영역별)
import { FONT_AREAS, FONTS, fontStack, fontsOf, type FontArea, type FontId } from '../domain/fonts';
import { validateSettings } from '../domain/settings';
import type { Settings } from '../domain/types';
import { nowIso } from '../store/user';
import type { AppContext } from './app';
import { h, iconLink, toast } from './dom';
import { applyFonts } from './fonts';
import { syncSection } from './sync-section';
import { loadSettings } from './today';

/** 영역마다 "이 화면이 이렇게 바뀐다"를 보여 주는 작은 예시 */
function previewOf(area: FontArea): HTMLElement {
  if (area === 'reading') {
    return h('div', {},
      h('div', { class: 'p-title' }, 'Your order has shipped'),
      h('div', { class: 'p-body' }, 'Thank you for your order. We shipped the items yesterday.'));
  }
  if (area === 'word') {
    return h('div', { class: 'row', style: 'align-items: baseline' },
      h('span', { class: 'p-word' }, 'ship'), h('span', { class: 'muted small', style: 'font-family: var(--font-ui)' }, '동사 · (물건을) 보내다'),
      h('span', { class: 'p-word', style: 'font-size: 22px' }, 'successfully'));
  }
  return h('div', {},
    h('div', { class: 'p-body' }, 'The new marketing campaign was launched _____ last month.'),
    h('div', { class: 'p-choices' }, ...['success', 'succeed', 'successful', 'successfully'].map((c, k) => h('span', {}, `(${'ABCD'[k]}) ${c}`))));
}

const PREVIEW_CAP: Record<FontArea, string> = {
  reading: '읽기 화면의 지문이 이 글씨로 바뀌어요',
  word: '단어 뜻 창·복습 단어·단어장이 이 글씨로 바뀌어요',
  question: 'Part 5 문제와 보기, 복습 예문이 이 글씨로 바뀌어요',
};

export async function renderSettings(root: HTMLElement, ctx: AppContext): Promise<void> {
  const s = await loadSettings(ctx);
  const chosen = fontsOf(s);
  const field = (label: string, input: HTMLInputElement, hint?: string) =>
    h('label', { class: 'field' }, h('span', {}, label), input, hint ? h('span', { class: 'muted small' }, hint) : null);
  const num = (value: number | undefined, attrs: Record<string, string>) =>
    h('input', { type: 'number', inputmode: 'numeric', value: value === undefined ? '' : String(value), ...attrs });

  const score = num(s.targetScore, { min: '10', max: '990', step: '5', placeholder: '예: 800', id: 'target-score' });
  const date = h('input', { type: 'date', value: s.targetDate ?? '', id: 'target-date' });
  const reviews = num(s.dailyReviews, { min: '0', step: '1', id: 'daily-reviews' });
  const passages = num(s.dailyPassages, { min: '0', step: '1', id: 'daily-passages' });
  const part5 = num(s.dailyPart5, { min: '0', step: '1', id: 'daily-part5' });
  const errorsEl = h('ul', { class: 'errors', role: 'alert' });

  // 영어 글씨체: 영역마다 5개 중 하나. 고르는 즉시 예시가 그 글씨로 바뀐다
  const fontSections = FONT_AREAS.map((area) => {
    const preview = h('div', { class: 'font-preview', 'data-area': area.id, style: `font-family: ${fontStack(chosen[area.id])}` },
      h('span', { class: 'cap', style: 'font-family: var(--font-ui)' }, PREVIEW_CAP[area.id]),
      previewOf(area.id));
    const options = FONTS.map((f) => {
      const input = h('input', { type: 'radio', name: `font-${area.id}`, value: f.id, id: `font-${area.id}-${f.id}`, ...(chosen[area.id] === f.id ? { checked: true } : {}) });
      input.addEventListener('change', () => {
        chosen[area.id] = f.id;
        preview.style.fontFamily = fontStack(f.id);
      });
      return h('label', { class: 'font-opt', for: `font-${area.id}-${f.id}` }, input,
        h('span', {}, h('span', { class: 'fname', style: `font-family: ${f.stack}` }, f.name), h('div', { class: 'fnote' }, f.note)));
    });
    return h('fieldset', { class: 'font-area' },
      h('legend', {}, area.label),
      h('div', { class: 'muted small' }, area.where),
      ...options,
      preview);
  });

  const form = h('form', { class: 'settings', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const next: Settings = {
      userId: s.userId,
      dailyReviews: Number(reviews.value),
      dailyPassages: Number(passages.value),
      dailyPart5: Number(part5.value),
      fonts: { ...chosen } as Record<FontArea, FontId>,
      updatedAt: nowIso(),
      ...(score.value ? { targetScore: Number(score.value) } : {}),
      ...(date.value ? { targetDate: date.value } : {}),
    };
    // 브라우저 기본 검사 대신 설계 규칙(validateSettings)으로 검사하고 한국어로 알려 준다
    const errors = validateSettings(next);
    errorsEl.replaceChildren(...errors.map((m) => h('li', {}, m)));
    if (errors.length) return;
    try {
      await ctx.db.saveSettings(next);
    } catch {
      toast('저장하지 못했어요');
      return;
    }
    applyFonts(next);
    toast('저장했어요');
    ctx.go('#/');
  } },
    h('h2', {}, '토익 목표'),
    field('목표 점수', score, '10~990점, 5점 단위. 비워 두면 표시 안 함'),
    field('시험 날짜', date, '비워 두면 D-day 숨김'),
    h('h2', {}, '하루 목표량'),
    field('복습 카드 수', reviews),
    field('새 글 수', passages),
    field('Part 5 문제 수', part5),
    h('h2', {}, '영어 글씨체'),
    h('p', { class: 'muted small', style: 'margin: 0' }, '화면마다 따로 고를 수 있어요. 시험지 글씨는 토익 공식 샘플 문제지의 문제·보기 글씨(Arial)예요.'),
    ...fontSections,
    errorsEl,
    h('button', { class: 'btn primary big', type: 'submit' }, '저장'),
  );
  root.append(h('header', { class: 'top' }, iconLink('back', '홈으로', '#/'), h('h1', {}, '설정')), syncSection(ctx), form);
}
