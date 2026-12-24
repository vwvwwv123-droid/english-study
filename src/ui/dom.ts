/** 작은 화면 도우미: h('p', {class: 'x'}, '글', 자식…) */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | ((e: Event) => void)> = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** 브라우저 내장 읽어 주기 (무료, 기기마다 목소리가 다름) */
export function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

export function toast(msg: string): void {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 1800);
}

const ICONS = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6h-6v6H4z"/>',
  book: '<path d="M4 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H4z"/><path d="M20 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/>',
  cards: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 9h6M9 13h6"/>',
  chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  gear: '<path d="M10.22 5.13L10.35 2.14L13.65 2.14L13.78 5.13L15.6 5.88L17.81 3.86L20.14 6.19L18.12 8.4L18.87 10.22L21.86 10.35L21.86 13.65L18.87 13.78L18.12 15.6L20.14 17.81L17.81 20.14L15.6 18.12L13.78 18.87L13.65 21.86L10.35 21.86L10.22 18.87L8.4 18.12L6.19 20.14L3.86 17.81L5.88 15.6L5.13 13.78L2.14 13.65L2.14 10.35L5.13 10.22L5.88 8.4L3.86 6.19L6.19 3.86L8.4 5.88z"/><circle cx="12" cy="12" r="3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  sound: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
} as const;
export type IconName = keyof typeof ICONS;

/** 선 아이콘 (글자색을 따른다). 고정된 모양만 넣으므로 innerHTML을 써도 안전 */
export function icon(name: IconName, size = 22): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, String(v));
  s.innerHTML = ICONS[name];
  return s;
}

/** 아이콘만 있는 버튼 (글자 대신 aria-label) */
export function iconButton(name: IconName, label: string, onclick: () => void): HTMLButtonElement {
  return h('button', { class: 'icon-btn', 'aria-label': label, onclick }, icon(name));
}

/** 아이콘만 있는 링크 */
export function iconLink(name: IconName, label: string, href: string): HTMLAnchorElement {
  return h('a', { class: 'icon-btn', 'aria-label': label, href }, icon(name));
}

/**
 * 화면 아래 회색 판 (설계 D18). 누를 것은 모두 여기에 모은다. 비어 있으면 안 보인다.
 * 내용을 바꿀 때는 setPanel을 쓴다: 바뀐 직후 0.3초는 눌리지 않아 두 번 눌러 잘못 고르는 일을 막는다.
 */
export function panel(label: string): HTMLElement {
  return h('section', { class: 'panel', 'aria-label': label });
}

export function setPanel(el: HTMLElement, ...children: (Node | null)[]): void {
  el.replaceChildren(h('div', { class: 'panel-in' }, ...children));
}

/** 판 안의 한 줄 버튼. 번호는 CSS가 data-n으로 그린다 */
export function optRow(n: string | number, text: string, onclick: () => void, extra: { cls?: string; note?: string } = {}): HTMLButtonElement {
  return h('button', { class: 'opt' + (extra.cls ? ' ' + extra.cls : ''), 'data-n': String(n), onclick },
    h('span', { class: 'opt-text' }, text), extra.note ? h('span', { class: 'opt-note' }, extra.note) : null);
}

/** 채점 표시: 정답 줄은 노랗게, 내가 틀리게 고른 줄은 취소선 */
export function markOptions(rows: HTMLButtonElement[], answer: number, chosen: number): void {
  rows.forEach((b, k) => {
    b.disabled = true;
    if (k === answer) b.classList.add('right');
    else if (k === chosen) b.classList.add('wrong');
  });
}
