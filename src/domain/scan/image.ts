// 사진 보정. 화면 없이 테스트할 수 있게 숫자 배열만 다룬다.
import type { LineBox, Picture } from './types';

export function newPicture(width: number, height: number): Picture {
  return { data: new Uint8ClampedArray(width * height * 4), width, height };
}

/** 시계 방향으로 90도씩 n번 돌린다 */
export function turn(p: Picture, n: 0 | 1 | 2 | 3): Picture {
  if (n === 0) return p;
  const swap = n !== 2;
  const out = newPicture(swap ? p.height : p.width, swap ? p.width : p.height);
  const src = new Uint32Array(p.data.buffer, p.data.byteOffset, p.width * p.height);
  const dst = new Uint32Array(out.data.buffer);
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const [nx, ny] = n === 1 ? [p.height - 1 - y, x] : n === 2 ? [p.width - 1 - x, p.height - 1 - y] : [y, p.width - 1 - x];
      dst[ny * out.width + nx] = src[y * p.width + x]!;
    }
  }
  return out;
}

/** 크기 바꾸기. 줄일 때는 겹치는 칸을 평균 내서 얇은 획이 사라지지 않게 한다 */
export function resize(p: Picture, width: number, height: number): Picture {
  const out = newPicture(width, height);
  const sx = p.width / width, sy = p.height / height;
  const nx = Math.min(4, Math.max(1, Math.round(sx))), ny = Math.min(4, Math.max(1, Math.round(sy)));
  const px = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          sample(p, (x + (i + 0.5) / nx) * sx - 0.5, (y + (j + 0.5) / ny) * sy - 0.5, px);
          r += px[0]!; g += px[1]!; b += px[2]!;
        }
      }
      const o = (y * width + x) * 4, n = nx * ny;
      out.data[o] = r / n; out.data[o + 1] = g / n; out.data[o + 2] = b / n; out.data[o + 3] = 255;
    }
  }
  return out;
}

/** (x, y) 자리의 색을 주변 네 칸을 섞어 읽는다. 밖이면 가장자리 색 */
function sample(p: Picture, x: number, y: number, out: number[]): void {
  const cx = Math.min(Math.max(x, 0), p.width - 1), cy = Math.min(Math.max(y, 0), p.height - 1);
  const x0 = Math.floor(cx), y0 = Math.floor(cy);
  const x1 = Math.min(x0 + 1, p.width - 1), y1 = Math.min(y0 + 1, p.height - 1);
  const fx = cx - x0, fy = cy - y0, d = p.data;
  const a = (y0 * p.width + x0) * 4, b = (y0 * p.width + x1) * 4, c = (y1 * p.width + x0) * 4, e = (y1 * p.width + x1) * 4;
  for (let k = 0; k < 3; k++) {
    out[k] = (d[a + k]! * (1 - fx) + d[b + k]! * fx) * (1 - fy) + (d[c + k]! * (1 - fx) + d[e + k]! * fx) * fy;
  }
}

/**
 * 줄 하나를 반듯하게 펴서 잘라 낸다. 기울기는 줄마다 따로 펴므로 비스듬히 찍은 사진도 된다.
 * 휜 줄은 가운데로 갈수록 bend만큼 내려가며 따라 읽는다.
 */
export function cropLine(p: Picture, b: LineBox, height: number, maxWidth = 3200): Picture {
  const width = Math.max(8, Math.min(maxWidth, Math.round((b.w / b.h) * height)));
  const out = newPicture(width, height);
  const cos = Math.cos(b.angle), sin = Math.sin(b.angle);
  const n = Math.min(4, Math.max(1, Math.round(b.h / height)));
  const px = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, bl = 0;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const u = (x + (i + 0.5) / n) / width - 0.5, v = (y + (j + 0.5) / n) / height - 0.5;
          const dx = u * b.w, dy = v * b.h + b.bend * (1 - 4 * u * u) - b.bend / 2;
          sample(p, b.cx + dx * cos - dy * sin, b.cy + dx * sin + dy * cos, px);
          r += px[0]!; g += px[1]!; bl += px[2]!;
        }
      }
      const o = (y * width + x) * 4, m = n * n;
      out.data[o] = r / m; out.data[o + 1] = g / m; out.data[o + 2] = bl / m; out.data[o + 3] = 255;
    }
  }
  return out;
}

/** 줄의 일부(가로 0~1)만 가리키는 자리 */
export function partOf(b: LineBox, from: number, to: number): LineBox {
  const u = (from + to) / 2 - 0.5;
  const dx = u * b.w, dy = b.bend * (1 - 4 * u * u) - b.bend / 2;
  const cos = Math.cos(b.angle), sin = Math.sin(b.angle);
  return { cx: b.cx + dx * cos - dy * sin, cy: b.cy + dx * sin + dy * cos, w: b.w * (to - from), h: b.h, angle: b.angle, bend: b.bend * (to - from) ** 2 };
}

const luma = (d: Uint8ClampedArray, o: number) => (d[o]! * 77 + d[o + 1]! * 150 + d[o + 2]! * 29) >> 8;

/**
 * 그림자·대비 보정. 칸마다 종이 밝기와 글자 어둡기를 재서 고르게 편다(CLAHE처럼 칸별로, 늘리는 정도에 한도).
 * 흑백으로 자르지 않는다: 얇은 획이 끊기기 때문.
 */
export function enhance(p: Picture, tile = Math.max(24, Math.round(Math.max(p.width, p.height) / 24))): Picture {
  const gw = Math.max(1, Math.ceil(p.width / tile)), gh = Math.max(1, Math.ceil(p.height / tile));
  const lo = new Float32Array(gw * gh), hi = new Float32Array(gw * gh);
  const hist = new Uint32Array(256);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      hist.fill(0);
      // 옆 칸까지 반씩 겹쳐 재서, 칸 하나가 통째로 글자나 빈 종이여도 크게 틀리지 않게
      const x0 = Math.max(0, Math.round((gx - 0.5) * tile)), x1 = Math.min(p.width, Math.round((gx + 1.5) * tile));
      const y0 = Math.max(0, Math.round((gy - 0.5) * tile)), y1 = Math.min(p.height, Math.round((gy + 1.5) * tile));
      let n = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { hist[luma(p.data, (y * p.width + x) * 4)]!++; n++; }
      const at = (q: number) => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]!; if (c >= n * q) return v; } return 255; };
      const h = at(0.85), l = at(0.02);
      hi[gy * gw + gx] = h;
      lo[gy * gw + gx] = Math.min(l, h - 70); // 한도: 빈 종이의 얼룩을 글자처럼 키우지 않는다
    }
  }
  const out = newPicture(p.width, p.height);
  const grid = (g: Float32Array, x: number, y: number) => {
    const fx = Math.min(Math.max(x / tile - 0.5, 0), gw - 1), fy = Math.min(Math.max(y / tile - 0.5, 0), gh - 1);
    const a = Math.floor(fx), b = Math.floor(fy), c = Math.min(a + 1, gw - 1), d = Math.min(b + 1, gh - 1), u = fx - a, v = fy - b;
    return (g[b * gw + a]! * (1 - u) + g[b * gw + c]! * u) * (1 - v) + (g[d * gw + a]! * (1 - u) + g[d * gw + c]! * u) * v;
  };
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const o = (y * p.width + x) * 4, l = grid(lo, x, y), k = 235 / Math.max(1, grid(hi, x, y) - l);
      for (let c = 0; c < 3; c++) out.data[o + c] = 10 + (p.data[o + c]! - l) * k;
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/** 흐린 글자를 또렷하게 (언샤프). 잘라 낸 줄에만 쓴다 */
export function sharpen(p: Picture, amount = 0.8): Picture {
  const out = newPicture(p.width, p.height), { width: w, height: h, data: d } = p;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const l = y * w + Math.max(0, x - 1), r = y * w + Math.min(w - 1, x + 1), t = Math.max(0, y - 1) * w + x, b = Math.min(h - 1, y + 1) * w + x;
      for (let c = 0; c < 3; c++) {
        const blur = (d[l * 4 + c]! + d[r * 4 + c]! + d[t * 4 + c]! + d[b * 4 + c]!) / 4;
        out.data[o + c] = d[o + c]! + (d[o + c]! - blur) * amount;
      }
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/** 형광펜이 칠해졌나: 밝은 바탕인데 색이 진한 점의 비율 */
export function isHighlighted(line: Picture): boolean {
  let hit = 0, n = 0;
  for (let o = 0; o < line.data.length; o += 16) {
    const r = line.data[o]!, g = line.data[o + 1]!, b = line.data[o + 2]!;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx > 150) { n++; if ((mx - mn) / mx > 0.35) hit++; }
  }
  return n > 20 && hit / n > 0.5;
}
