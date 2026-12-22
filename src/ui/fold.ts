// 화살표를 누르면 아래로 펼쳐지는 줄 (D20). 같은 묶음에서는 하나만 펼쳐진다
import { h, icon } from './dom';

export interface Fold { el: HTMLElement; button: HTMLButtonElement; body: HTMLElement; toggle: (open: boolean) => void }

export function makeFold(id: string, button: HTMLButtonElement, body: HTMLElement, el: HTMLElement): Fold {
  body.id = id;
  body.hidden = true;
  button.setAttribute('aria-controls', id);
  button.setAttribute('aria-expanded', 'false');
  return { el, button, body, toggle: (open) => {
    body.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  } };
}

/** 이름 + 지금 값 + 화살표 한 줄 */
export function foldRow(id: string, label: string, value: HTMLElement, ...content: Node[]): Fold {
  const button = h('button', { class: 'fold-row', type: 'button' }, h('b', {}, label), value, chevron());
  const body = h('div', { class: 'fold-body' }, ...content);
  return makeFold(id, button, body, h('div', { class: 'fold' }, button, body));
}

export function chevron(): HTMLElement {
  return h('span', { class: 'chev' }, icon('down'));
}

export function oneAtATime(folds: Fold[]): void {
  for (const f of folds) {
    f.button.addEventListener('click', () => {
      const open = Boolean(f.body.hidden);
      for (const o of folds) o.toggle(o === f && open);
      if (open) f.button.scrollIntoView({ block: 'nearest' }); // 위의 것이 접히면서 누른 줄이 화면 밖으로 밀렸을 때
    });
  }
}
