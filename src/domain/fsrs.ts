// FSRS-5 복습 일정 계산. 한자앱(조현우-한자앱/index.html, fPreview·fApply)에서 옮겼다.
// 기본 가중치, 목표 기억률 90%. 화면·저장과 무관한 순수 함수라서 테스트할 수 있다 (D4, N4).
import type { Rating } from './types';

/** FSRS-5 기본 가중치 (한자앱 FW와 같다) */
export const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621] as const;
const DECAY = -0.5;
const FACTOR = 19 / 81;
const RETENTION = 0.9;
export const DAY_MS = 86_400_000;
export const MIN_MS = 60_000;
/** 몰라요를 누르면 이만큼 뒤에 다시 (한자앱과 같다) */
export const AGAIN_MS = 10 * MIN_MS;

const w = (i: number): number => W[i]!;
const clampD = (d: number) => Math.min(10, Math.max(1, d));
const initD = (g: Rating) => clampD(w(4) - Math.exp(w(5) * (g - 1)) + 1);

/** 마지막 복습 뒤 t일이 지났을 때 기억하고 있을 확률 */
export function retrievability(tDays: number, stability: number): number {
  return Math.pow(1 + (FACTOR * tDays) / stability, DECAY);
}

/** 기억률이 90%로 떨어질 때까지의 날 수. 목표 기억률이 90%면 안정도(stability)와 같다. */
export function intervalDays(stability: number): number {
  return (stability / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1);
}

function nextD(d: number, g: Rating): number {
  const d1 = d + (-w(6) * (g - 3) * (10 - d)) / 9;
  return clampD(w(7) * initD(4) + (1 - w(7)) * d1);
}
function recallS(d: number, s: number, r: number, g: Rating): number {
  const hard = g === 2 ? w(15) : 1;
  const easy = g === 4 ? w(16) : 1;
  return s * (Math.exp(w(8)) * (11 - d) * Math.pow(s, -w(9)) * (Math.exp(w(10) * (1 - r)) - 1) * hard * easy + 1);
}
function forgetS(d: number, s: number, r: number): number {
  return Math.min(s, w(11) * Math.pow(d, -w(12)) * (Math.pow(s + 1, w(13)) - 1) * Math.exp(w(14) * (1 - r)));
}
/** 같은 날(1일 안) 다시 본 경우 */
function shortS(s: number, g: Rating): number {
  return s * Math.exp(w(17) * (g - 3 + w(18)));
}

/** 카드의 기억 상태. 처음 보는 카드는 undefined */
export interface Memory {
  stability: number;
  difficulty: number;
  lastReviewedAt: string; // ISO 시각
}

export interface Next {
  stability: number;
  difficulty: number;
  /** 다음 복습까지 날 수. 몰라요는 0 (10분 뒤) */
  days: number;
  due: Date;
}

/** 그날 아침 8시 (기기 시간대). 한자앱 at8과 같다. */
export function at8(t: number): Date {
  const d = new Date(t);
  d.setHours(8, 0, 0, 0);
  return d;
}

/** 버튼 4개(몰라요/어려움/알아요/쉬움)를 각각 눌렀을 때의 다음 상태 */
export function preview(mem: Memory | undefined, now: Date): Record<Rating, Next> {
  const t0 = now.getTime();
  const raw = {} as Record<Rating, { stability: number; difficulty: number; days: number }>;
  for (const g of [1, 2, 3, 4] as const) {
    let s: number;
    let d: number;
    if (!mem) {
      s = w(g - 1);
      d = initD(g);
    } else {
      const t = Math.max(0, (t0 - Date.parse(mem.lastReviewedAt)) / DAY_MS);
      const r = retrievability(t, mem.stability);
      d = nextD(mem.difficulty, g);
      if (t < 1) s = shortS(mem.stability, g);
      else s = g === 1 ? forgetS(mem.difficulty, mem.stability, r) : recallS(mem.difficulty, mem.stability, r, g);
    }
    s = Math.max(0.1, s);
    raw[g] = { stability: s, difficulty: d, days: g === 1 ? 0 : Math.min(36500, Math.max(1, Math.round(intervalDays(s)))) };
  }
  // 간격 순서 지키기: 어려움 <= 알아요 < 쉬움 (한자앱과 같다)
  raw[2].days = Math.min(raw[2].days, raw[3].days);
  raw[3].days = Math.max(raw[3].days, raw[2].days + (mem ? 1 : 0));
  raw[4].days = Math.max(raw[4].days, raw[3].days + 1);
  const out = {} as Record<Rating, Next>;
  for (const g of [1, 2, 3, 4] as const) {
    out[g] = { ...raw[g], due: g === 1 ? new Date(t0 + AGAIN_MS) : at8(t0 + raw[g].days * DAY_MS) };
  }
  return out;
}

/** 버튼 아래 표시: "10분 뒤", "3일 뒤", "2개월 뒤", "1.5년 뒤" */
export function intervalLabel(days: number): string {
  if (days <= 0) return '10분 뒤';
  if (days < 30) return days + '일 뒤';
  if (days < 365) return Math.round(days / 30) + '개월 뒤';
  return (days / 365).toFixed(1).replace('.0', '') + '년 뒤';
}
