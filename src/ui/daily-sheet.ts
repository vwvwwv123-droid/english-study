// 하루 목표량을 정하는 판 (D20): 아래에서 올라오고, 알람 맞추듯 숫자를 굴리거나 직접 넣는다
import { DAILY_ITEMS, wheelValues, type DailyKey } from '../domain/settings';
import { h } from './dom';

export type Daily = Record<DailyKey, number>;

const ROW = 44; // 숫자 한 줄 높이 (CSS .reel div와 같아야 한다)
const SLIDE_MS = 320;

interface Wheel { el: HTMLElement; get: () => number; set: (n: number) => void }

function wheel(label: string, max: number, step: number, onChange: (n: number) => void): Wheel {
  const el = h('div', { class: 'reel', tabindex: '0', role: 'spinbutton', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': String(max) });
  let list: number[] = [];
  let cur = 0;

  const rowAt = (top: number) => Math.max(0, Math.min(list.length - 1, Math.round(top / ROW)));
  const go = (i: number) => el.scrollTo({ top: Math.max(0, Math.min(list.length - 1, i)) * ROW, behavior: 'smooth' });
  /** 가운데에서 멀수록 작고 뒤로 넘어간 것처럼 */
  const look = () => {
    const c = el.scrollTop / ROW;
    for (let i = Math.max(0, Math.floor(c) - 4); i < Math.min(list.length, c + 5); i++) {
      const d = i - c;
      (el.children[i] as HTMLElement).style.transform = `perspective(300px) rotateX(${(-d * 20).toFixed(1)}deg) scale(${(1 - Math.min(0.3, Math.abs(d) * 0.12)).toFixed(3)})`;
    }
  };
  const set = (n: number) => {
    cur = n;
    list = wheelValues(max, step, n);
    el.replaceChildren(...list.map((v) => h('div', {}, String(v))));
    el.scrollTop = list.indexOf(n) * ROW;
    el.setAttribute('aria-valuenow', String(n));
    look();
  };

  el.addEventListener('scroll', () => {
    look();
    const n = list[rowAt(el.scrollTop)]!;
    if (n === cur) return;
    cur = n;
    el.setAttribute('aria-valuenow', String(n));
    onChange(n);
  });
  el.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (d === undefined) return;
    e.preventDefault();
    go(list.indexOf(cur) + d);
  });

  // 손가락은 브라우저 스크롤을 그대로 쓴다. 마우스는 잡아서 끌거나, 보이는 숫자를 누른다
  let drag: { y: number; top: number; moved: boolean; lastY: number; lastT: number; v: number } | null = null;
  let snap: ReturnType<typeof setTimeout> | undefined;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    drag = { y: e.clientY, top: el.scrollTop, moved: false, lastY: e.clientY, lastT: e.timeStamp, v: 0 };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (Math.abs(e.clientY - drag.y) > 4) {
      drag.moved = true;
      clearTimeout(snap);
      el.classList.add('drag');
    }
    if (!drag.moved) return;
    el.scrollTop = drag.top - (e.clientY - drag.y);
    drag.v = (drag.lastY - e.clientY) / Math.max(1, e.timeStamp - drag.lastT);
    drag.lastY = e.clientY;
    drag.lastT = e.timeStamp;
  });
  el.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const { moved, v } = drag;
    drag = null;
    if (moved) {
      go(rowAt(el.scrollTop + v * 180)); // 놓을 때 빠르기만큼 더 굴러간다
      snap = setTimeout(() => el.classList.remove('drag'), 450);
    } else {
      go(Math.round((el.scrollTop + e.clientY - el.getBoundingClientRect().top - el.clientHeight / 2) / ROW));
    }
  });
  el.addEventListener('pointercancel', () => {
    drag = null;
    el.classList.remove('drag');
  });
  return { el, get: () => cur, set };
}

/** 판을 연다. root 안에 넣으므로 화면을 옮기면 함께 사라진다 */
export function openDailySheet(root: HTMLElement, now: Daily, focus: DailyKey, onDone: (d: Daily) => void): void {
  const wheels = {} as Record<DailyKey, Wheel>;
  const cols = DAILY_ITEMS.map((it) => {
    const input = h('input', { inputmode: 'numeric', maxlength: '3', autocomplete: 'off', 'aria-label': it.label + ' 직접 입력' });
    const max = Math.max(it.max, now[it.key]);
    const w = (wheels[it.key] = wheel(it.label, max, it.step, (n) => (input.value = String(n))));
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      input.value = input.value.replace(/[^0-9]/g, '');
      if (input.value === '') return; // 지우고 새로 쓰는 중
      const n = Math.min(max, Number(input.value));
      if (n !== Number(input.value)) input.value = String(n);
      w.set(n);
    });
    input.addEventListener('blur', () => (input.value = String(w.get())));
    input.value = String(now[it.key]);
    return h('div', {}, h('b', {}, it.label), h('div', { class: 'wheel' }, w.el), h('label', { class: 'typein' }, '직접 입력', input));
  });

  const form = h('form', { class: 'sheet-card', novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const d = {} as Daily;
    for (const it of DAILY_ITEMS) d[it.key] = wheels[it.key].get();
    close();
    onDone(d);
  } },
    h('h2', { id: 'daily-h' }, '하루에 얼마나 할까요?'),
    h('p', { class: 'muted small' }, '숫자를 위아래로 밀거나, 아래 칸에 직접 넣으세요.'),
    h('div', { class: 'cols' }, ...cols),
    h('div', { class: 'act' },
      h('button', { type: 'button', onclick: () => close() }, '취소'),
      h('button', { type: 'submit' }, '이만큼 할게요')));
  const dlg = h('dialog', { class: 'daily-sheet', 'aria-labelledby': 'daily-h' }, form);

  // 자판이 올라오면 판을 그만큼 위로 올린다
  const vv = window.visualViewport;
  const lift = () => dlg.style.setProperty('--kb', Math.max(0, window.innerHeight - vv!.height - vv!.offsetTop) + 'px');
  vv?.addEventListener('resize', lift);

  let closing = false;
  function close(): void {
    if (closing) return;
    closing = true;
    vv?.removeEventListener('resize', lift);
    dlg.classList.remove('up');
    setTimeout(() => {
      dlg.close(); // 눌렀던 칸으로 초점이 돌아간다
      dlg.remove();
    }, SLIDE_MS);
  }
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) close();
  });

  root.append(dlg);
  dlg.showModal();
  for (const it of DAILY_ITEMS) wheels[it.key].set(now[it.key]);
  wheels[focus].el.focus({ preventScroll: true });
  void dlg.offsetHeight; // 내려가 있는 모양을 먼저 그려야 올라오는 움직임이 보인다
  dlg.classList.add('up');
}
