// 사진 보기: 두 손가락으로 키우기, 끌어서 움직이기, 자리 표시, 네모로 골라 다시 읽기
import type { LineBox, Picture } from '../domain/scan/types';
import { h } from './dom';

export interface Mark { boxes: LineBox[]; doubt: boolean; on: boolean }
export interface Rect { x: number; y: number; w: number; h: number }

export interface PhotoView {
  el: HTMLElement;
  setPicture(p: Picture): void;
  setMarks(m: Mark[]): void;
  /** 그 자리로 옮겨 크게 보여 준다. 비우면 전체 */
  focus(boxes: LineBox[]): void;
  /** 다음 한 번은 끌어서 네모를 고른다 */
  pick(on: boolean, done?: (r: Rect) => void): void;
}

export function photoView(onTap: (markIndex: number) => void): PhotoView {
  const canvas = h('canvas', { class: 'scan-photo', role: 'img', 'aria-label': '찍은 사진. 노란 자리는 확인이 필요한 글자' });
  const g = canvas.getContext('2d')!;
  let image: HTMLCanvasElement | undefined;
  let marks: Mark[] = [];
  let view = { x: 0, y: 0, k: 1 }; // 사진의 (x, y)가 왼쪽 위, k배
  let picking: ((r: Rect) => void) | undefined;
  let rect: Rect | undefined;
  let focused: LineBox[] = [];

  const size = () => ({ w: canvas.clientWidth || 1, h: canvas.clientHeight || 1 });
  const fit = () => (image ? Math.min(size().w / image.width, size().h / image.height) : 1);

  const draw = () => {
    if (!image) return;
    const s = size(), r = devicePixelRatio || 1;
    if (canvas.width !== Math.round(s.w * r) || canvas.height !== Math.round(s.h * r)) { canvas.width = Math.round(s.w * r); canvas.height = Math.round(s.h * r); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(view.k * r, 0, 0, view.k * r, -view.x * view.k * r, -view.y * view.k * r);
    g.drawImage(image, 0, 0);
    for (const m of marks) {
      if (!m.doubt && !m.on) continue;
      for (const b of m.boxes) {
        g.save();
        g.translate(b.cx, b.cy);
        g.rotate(b.angle);
        if (m.doubt) { g.fillStyle = 'rgba(255,225,77,.45)'; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); }
        if (m.on) { g.strokeStyle = '#2747ff'; g.lineWidth = 2.5 / view.k; g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h); }
        g.restore();
      }
    }
    if (rect) { g.strokeStyle = '#2747ff'; g.fillStyle = 'rgba(39,71,255,.15)'; g.lineWidth = 2.5 / view.k; g.fillRect(rect.x, rect.y, rect.w, rect.h); g.strokeRect(rect.x, rect.y, rect.w, rect.h); }
  };

  const clamp = () => {
    if (!image) return;
    const s = size();
    view.k = Math.min(Math.max(view.k, fit()), 6);
    const vw = s.w / view.k, vh = s.h / view.k;
    view.x = vw >= image.width ? (image.width - vw) / 2 : Math.min(Math.max(view.x, 0), image.width - vw);
    view.y = vh >= image.height ? (image.height - vh) / 2 : Math.min(Math.max(view.y, 0), image.height - vh);
  };
  const focus = (boxes: LineBox[]) => {
    focused = boxes;
    if (!image) return;
    if (boxes.length === 0) view.k = fit();
    else {
      const x0 = Math.min(...boxes.map((b) => b.cx - b.w / 2)), x1 = Math.max(...boxes.map((b) => b.cx + b.w / 2));
      const y0 = Math.min(...boxes.map((b) => b.cy - b.h)), y1 = Math.max(...boxes.map((b) => b.cy + b.h));
      const s = size();
      view.k = Math.min(s.w / ((x1 - x0) * 1.1), s.h / ((y1 - y0) * 1.15), 3);
      clamp();
      view.x = (x0 + x1) / 2 - s.w / view.k / 2;
      view.y = (y0 + y1) / 2 - s.h / view.k / 2;
    }
    clamp();
    draw();
  };
  new ResizeObserver(() => focus(focused)).observe(canvas);

  const at = (e: PointerEvent) => { const b = canvas.getBoundingClientRect(); return { x: view.x + (e.clientX - b.left) / view.k, y: view.y + (e.clientY - b.top) / view.k }; };
  const fingers = new Map<number, PointerEvent>();
  let start: { x: number; y: number } | undefined;
  let moved = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
    if (fingers.size === 1) { start = at(e); moved = 0; } else rect = undefined;
  });
  canvas.addEventListener('pointermove', (e) => {
    const old = fingers.get(e.pointerId);
    if (!old) return;
    moved += Math.hypot(e.clientX - old.clientX, e.clientY - old.clientY);
    if (fingers.size === 2) {
      const other = [...fingers.values()].find((f) => f.pointerId !== e.pointerId)!;
      const k = Math.hypot(e.clientX - other.clientX, e.clientY - other.clientY) / Math.max(1, Math.hypot(old.clientX - other.clientX, old.clientY - other.clientY));
      const c = at(other);
      const was = view.k;
      view.k = Math.min(Math.max(view.k * k, fit()), 6);
      view.x = c.x - ((c.x - view.x) * was) / view.k;
      view.y = c.y - ((c.y - view.y) * was) / view.k;
    } else if (picking && start) {
      const p = at(e);
      rect = { x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
    } else {
      view.x -= (e.clientX - old.clientX) / view.k;
      view.y -= (e.clientY - old.clientY) / view.k;
    }
    fingers.set(e.pointerId, e);
    clamp();
    draw();
  });
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId) || fingers.size > 0) return;
    if (picking && rect && rect.w > 8 && rect.h > 8) {
      const done = picking, r = rect;
      done(r);
    } else if (!picking && moved < 8 && e.type === 'pointerup') {
      const p = at(e);
      const hit = marks.findIndex((m) => m.boxes.some((b) => {
        const dx = p.x - b.cx, dy = p.y - b.cy, c = Math.cos(b.angle), s = Math.sin(b.angle);
        return Math.abs(dx * c + dy * s) < b.w / 2 && Math.abs(-dx * s + dy * c) < b.h / 2;
      }));
      if (hit >= 0) onTap(hit);
    }
    start = undefined;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  return {
    el: canvas,
    setPicture(p) {
      const same = image?.width === p.width && image.height === p.height;
      image = document.createElement('canvas');
      image.width = p.width;
      image.height = p.height;
      image.getContext('2d')!.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), 0, 0);
      if (same) draw(); else focus([]);
    },
    setMarks(m) { marks = m; draw(); },
    focus,
    pick(on, done) { picking = on ? done : undefined; rect = undefined; canvas.classList.toggle('picking', on); draw(); },
  };
}
