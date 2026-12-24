// 글자 찾기 모델의 결과(점마다 "글자일 확률")에서 줄의 자리를 뽑는다.
import type { LineBox } from './types';

const THRESH = 0.3;
const BOX_THRESH = 0.55;
const UNCLIP = 1.6; // 모델은 글자를 실제보다 좁게 찾으므로 넓힌다

/** prob: w×h 확률. scaleX·scaleY: 원래 사진으로 되돌리는 배율 */
export function findBoxes(prob: Float32Array, w: number, h: number, scaleX: number, scaleY: number): LineBox[] {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const found: { xs: number[]; ys: number[] }[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || prob[s]! < THRESH) continue;
    seen[s] = 1;
    stack.push(s);
    const xs: number[] = [], ys: number[] = [];
    let sum = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      xs.push(x * scaleX); ys.push(y * scaleY);
      sum += prob[i]!;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!seen[j] && prob[j]! >= THRESH) { seen[j] = 1; stack.push(j); }
        }
      }
    }
    if (xs.length >= 12 && sum / xs.length >= BOX_THRESH) found.push({ xs, ys });
  }
  // 긴 줄들의 기울기를 먼저 구하고, 짧은 낱말은 그 기울기에 가까운 쪽으로 정한다
  const rects = found.map((c) => ({ c, r: minRect(c.xs, c.ys) }));
  const long = rects.filter(({ r }) => Math.max(r.w, r.h) > 3 * Math.min(r.w, r.h));
  const lean = median(long.map(({ r }) => flat(r.w >= r.h ? r.angle : r.angle + Math.PI / 2)));
  return rects.map(({ c, r }) => {
    let { w: bw, h: bh, angle } = r;
    const isLong = Math.max(bw, bh) > 3 * Math.min(bw, bh);
    const wantSwap = isLong ? bh > bw : Math.abs(flat(angle - lean)) > Math.PI / 4;
    if (wantSwap) { [bw, bh] = [bh, bw]; angle += Math.PI / 2; }
    angle = flat(angle);
    const bend = isLong ? bendOf(c.xs, c.ys, r.cx, r.cy, angle, bw) : 0;
    const flatH = Math.max(bh - Math.abs(bend), bh * 0.4);
    const grow = (bw * flatH * UNCLIP) / (2 * (bw + flatH));
    return { cx: r.cx, cy: r.cy, w: bw + 2 * grow, h: flatH + 2 * grow, angle, bend };
  }).filter((b) => Math.min(b.w, b.h) >= 6);
}

/** 각도를 -90도~90도로 */
const flat = (a: number) => { let x = a; while (x > Math.PI / 2) x -= Math.PI; while (x <= -Math.PI / 2) x += Math.PI; return x; };

export function median(v: number[]): number {
  if (v.length === 0) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[s.length >> 1]!;
}

/** 점들을 감싸는 가장 작은 기울어진 네모 */
function minRect(xs: number[], ys: number[]): { cx: number; cy: number; w: number; h: number; angle: number } {
  const hull = convexHull(xs.map((x, i) => [x, ys[i]!] as [number, number]));
  let best = { area: Infinity, cx: xs[0]!, cy: ys[0]!, w: 1, h: 1, angle: 0 };
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!, b = hull[(i + 1) % hull.length]!;
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of hull) {
      const u = x * cos + y * sin, v = -x * sin + y * cos;
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w * h < best.area) {
      const mu = (x0 + x1) / 2, mv = (y0 + y1) / 2;
      best = { area: w * h, cx: mu * cos - mv * sin, cy: mu * sin + mv * cos, w, h, angle };
    }
  }
  return best;
}

function convexHull(pts: [number, number][]): [number, number][] {
  const p = pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** 줄이 휜 정도: 양 끝과 가운데의 높이 차 */
function bendOf(xs: number[], ys: number[], cx: number, cy: number, angle: number, w: number): number {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const sum = [0, 0, 0], n = [0, 0, 0];
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - cx, dy = ys[i]! - cy;
    const u = (dx * cos + dy * sin) / w, v = -dx * sin + dy * cos;
    const k = u < -0.35 ? 0 : u > 0.35 ? 2 : Math.abs(u) < 0.1 ? 1 : -1;
    if (k >= 0) { sum[k]! += v; n[k]!++; }
  }
  if (!n[0] || !n[1] || !n[2]) return 0;
  return ((sum[1]! / n[1]) - (sum[0]! / n[0] + sum[2]! / n[2]) / 2) / 0.72; // 끝 구간의 평균 자리(0.42)만큼 보정
}
