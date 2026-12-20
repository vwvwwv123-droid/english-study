// 목표 설정 (F20, D12). 목표 점수·시험 날짜·하루 목표량
import { validateSettings } from '../domain/settings';
import type { Settings } from '../domain/types';
import { nowIso } from '../store/user';
import type { AppContext } from './app';
import { h, toast } from './dom';
import { loadSettings } from './today';

export async function renderSettings(root: HTMLElement, ctx: AppContext): Promise<void> {
  const s = await loadSettings(ctx);
  const field = (label: string, input: HTMLInputElement, hint?: string) =>
    h('label', { class: 'field' }, h('span', {}, label), input, hint ? h('span', { class: 'muted small' }, hint) : null);
  const num = (value: number | undefined, attrs: Record<string, string>) =>
    h('input', { type: 'number', inputmode: 'numeric', value: value === undefined ? '' : String(value), ...attrs });

  const score = num(s.targetScore, { min: '10', max: '990', step: '5', placeholder: '예: 800' });
  const date = h('input', { type: 'date', value: s.targetDate ?? '' });
  const reviews = num(s.dailyReviews, { min: '0', step: '1' });
  const passages = num(s.dailyPassages, { min: '0', step: '1' });
  const part5 = num(s.dailyPart5, { min: '0', step: '1' });
  const errorsEl = h('ul', { class: 'errors', role: 'alert' });

  // 브라우저 기본 검사 대신 설계 규칙(validateSettings)으로 검사하고 한국어로 알려 준다
  const form = h('form', { class: 'settings', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const next: Settings = {
      userId: s.userId,
      dailyReviews: Number(reviews.value),
      dailyPassages: Number(passages.value),
      dailyPart5: Number(part5.value),
      updatedAt: nowIso(),
      ...(score.value ? { targetScore: Number(score.value) } : {}),
      ...(date.value ? { targetDate: date.value } : {}),
    };
    const errors = validateSettings(next);
    errorsEl.replaceChildren(...errors.map((m) => h('li', {}, m)));
    if (errors.length) return;
    try {
      await ctx.db.saveSettings(next);
    } catch {
      toast('저장하지 못했어요');
      return;
    }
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
    errorsEl,
    h('button', { class: 'btn primary', type: 'submit' }, '저장'),
  );
  root.append(h('header', { class: 'top' }, h('a', { class: 'btn small', href: '#/' }, '← 홈'), h('h1', {}, '설정'), h('span', {})), form);
}
