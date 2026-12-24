import { describe, expect, it } from 'vitest';
import { compare, decode, textOf } from './ctc';
import { findBoxes } from './detect';
import { cropLine, enhance, isHighlighted, newPicture, turn } from './image';
import { crossCheck, toEntries } from './layout';
import { WordList } from './spell';
import type { Picture, ReadChar, ReadLine } from './types';

const words = new WordList(['the', 'to', 'report', 'is', 'he', 'had', 'project', 'abandon', 'accurate', 'modern', 'candidate', 'look', 'forward', 'please', 'make', 'sure', 'of', 'team', 'deadline']);
const chars = (t: string, conf = 0.99): ReadChar[] => [...t].map((ch, i, a) => ({ ch, conf, at: (i + 0.5) / a.length }));
/** x, y = 왼쪽 위 */
const line = (text: string, x: number, y: number, o: { h?: number; angle?: number; conf?: number } = {}): ReadLine => {
  const h = o.h ?? 40, w = text.length * 18;
  return { box: { cx: x + w / 2, cy: y + h / 2, w, h, angle: o.angle ?? 0, bend: 0 }, chars: chars(text, o.conf), highlighted: false };
};
const cards = (ls: ReadLine[]) => toEntries(ls, words).entries.map((e) => [e.en.text, e.ko.text, e.example.text, e.exampleKo.text]);

const paper = (w: number, h: number, v = 240): Picture => { const p = newPicture(w, h); p.data.fill(v); return p; };
const rect = (p: Picture, x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.data.set([...rgb, 255], (y * p.width + x) * 4);
};
const at = (p: Picture, x: number, y: number) => p.data[(y * p.width + x) * 4]!;

describe('사진 보정', () => {
  it('90도씩 네 번 돌리면 처음과 같고, 한 번 돌리면 왼쪽 위가 오른쪽 위로', () => {
    const p = paper(6, 4);
    rect(p, 0, 0, 1, 1, [0, 0, 0]);
    const once = turn(p, 1);
    expect([once.width, once.height, at(once, 3, 0)]).toEqual([4, 6, 0]);
    expect(turn(turn(once, 1), 2).data).toEqual(p.data);
    expect(turn(once, 3).data).toEqual(p.data);
  });
  it('그림자 진 쪽의 종이도 밝아지고, 글자는 어두운 채로 남는다', () => {
    const p = paper(240, 120, 230);
    rect(p, 120, 0, 240, 120, [90, 90, 90]);
    rect(p, 40, 50, 60, 56, [40, 40, 40]);
    rect(p, 180, 50, 200, 56, [15, 15, 15]);
    const e = enhance(p, 40);
    expect(at(e, 215, 20)).toBeGreaterThan(200);
    expect(at(e, 190, 53)).toBeLessThan(90);
  });
  it('기울어진 줄을 반듯하게 잘라 낸다', () => {
    const p = paper(200, 200);
    for (let t = -60; t <= 60; t++) for (let d = -3; d <= 3; d++) {
      const x = Math.round(100 + t * Math.cos(0.4) - d * Math.sin(0.4)), y = Math.round(100 + t * Math.sin(0.4) + d * Math.cos(0.4));
      p.data.set([0, 0, 0, 255], (y * 200 + x) * 4);
    }
    const c = cropLine(p, { cx: 100, cy: 100, w: 100, h: 20, angle: 0.4, bend: 0 }, 20);
    expect([10, 50, 90].map((x) => at(c, x, 10) < 60)).toEqual([true, true, true]);
    expect(at(c, 50, 1)).toBeGreaterThan(200);
  });
  it('형광펜을 친 줄만 알아본다', () => {
    const p = paper(100, 24);
    expect(isHighlighted(p)).toBe(false);
    rect(p, 0, 0, 100, 24, [250, 235, 80]);
    expect(isHighlighted(p)).toBe(true);
  });
});

describe('줄 자리 찾기', () => {
  it('기울어진 덩어리의 각도와 크기를 구하고, 흐릿한 얼룩은 버린다', () => {
    const w = 200, h = 120, prob = new Float32Array(w * h);
    for (let t = -50; t <= 50; t += 0.5) for (let d = -5; d <= 5; d += 0.5) {
      prob[Math.round(60 + t * Math.sin(0.2) + d * Math.cos(0.2)) * w + Math.round(100 + t * Math.cos(0.2) - d * Math.sin(0.2))] = 0.9;
    }
    for (let y = 5; y < 12; y++) for (let x = 5; x < 20; x++) prob[y * w + x] = 0.35;
    const boxes = findBoxes(prob, w, h, 2, 2);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.angle).toBeCloseTo(0.2, 1);
    expect(boxes[0]!.cx).toBeCloseTo(200, -1);
    expect(boxes[0]!.w).toBeGreaterThan(200);
  });
});

describe('글자 해석', () => {
  it('겹친 글자를 하나로, 두 번째 후보를 남긴다', () => {
    // 분류: 0 없음, 1 a, 2 b, 3 띄어쓰기
    const p = new Float32Array([0, 0.9, 0.1, 0, 0, 0.8, 0.2, 0, 1, 0, 0, 0, 0, 0.6, 0.4, 0, 0, 0, 0, 1, 0, 0, 0.7, 0]);
    const r = decode(p, 6, 4, ['a', 'b']);
    expect(textOf(r)).toBe('aa b');
    expect(r[1]).toMatchObject({ ch: 'a', alt: 'b' });
  });
  it('두 번 읽어 다르면 그 글자만 자신 없음으로, 글자 수가 달라도 짝을 맞춘다', () => {
    const r = compare(chars('보장하다', 0.9), chars('보상하다', 0.85));
    expect(r.map((c) => c.conf < 0.8)).toEqual([false, true, false, false]);
    expect(r[1]!.alt).toBe('상');
    expect(compare(chars('버리다, 포기', 0.9), chars('버리다 포기', 0.85)).every((c) => c.conf > 0.8)).toBe(true); // 쉼표 차이는 무시
  });
});

describe('단어장 모양으로 묶기', () => {
  it('표: 번호 | 단어 | 뜻', () => {
    expect(cards([line('01', 0, 0), line('abandon', 80, 0), line('버리다,포기하다', 400, 0), line('02', 0, 60), line('accurate', 80, 60), line('정확한', 400, 60)]))
      .toEqual([['abandon', '버리다, 포기하다', '', ''], ['accurate', '정확한', '', '']]);
  });
  it('발음기호·품사·예문·해석', () => {
    expect(cards([line('abandon [əbændən]', 0, 0), line('v.버리다', 0, 50), line('He had to abandon', 0, 100), line('the project.', 0, 150), line('그는 포기해야 했다.', 0, 200)]))
      .toEqual([['abandon', 'v. 버리다', 'He had to abandon the project.', '그는 포기해야 했다.']]);
  });
  it('한 줄에 붙은 단어와 뜻, 두 단으로 나뉜 책', () => {
    expect(cards([line('1. abandon v. 버리다', 0, 0), line('candidate 지원자', 700, 0), line('2. accurate adj. 정확한', 0, 60), line('deadline 마감일', 700, 60)]))
      .toEqual([['abandon', 'v. 버리다', '', ''], ['accurate', 'adj. 정확한', '', ''], ['candidate', '지원자', '', ''], ['deadline', '마감일', '', '']]);
  });
  it('기울어져도 옆 줄 뜻과 짝이 바뀌지 않는다', () => {
    const tilt = (l: ReadLine): ReadLine => { const a = 0.15, { cx, cy } = l.box; return { ...l, box: { ...l.box, cx: cx * Math.cos(a) - cy * Math.sin(a), cy: cx * Math.sin(a) + cy * Math.cos(a), angle: a } }; };
    expect(cards([line('abandon', 0, 0), line('버리다 포기하다', 600, 0), line('accurate', 0, 60), line('정확한 것의', 600, 60)].map(tilt)).map((c) => c[1])).toEqual(['버리다 포기하다', '정확한 것의']);
  });
  it('뜻을 못 찾거나 문장이 잘렸으면 확인을 받는다', () => {
    const [a] = toEntries([line('abandon', 0, 0), line('He had to abandon the', 0, 50)], words).entries;
    expect([a!.ko.uncertain, a!.example.uncertain, a!.en.uncertain]).toEqual([true, true, false]);
  });
  it('작은 글자는 더 엄하게 본다', () => {
    const of = (h: number) => toEntries([line('abandon', 0, 0, { h }), line('버리다', 300, 0, { h, conf: 0.9 })], words).entries[0]!.ko.uncertain;
    expect([of(40), of(18)]).toEqual([false, true]);
  });
  it('못 읽은 글자는 지어내지 않고 [?]', () => {
    const l = line('버리다', 300, 0);
    l.chars[1]!.conf = 0.1;
    expect(toEntries([line('abandon', 0, 0), l], words).entries[0]!.ko).toMatchObject({ raw: '버[?]다', uncertain: true });
  });
});

describe('철자 확인', () => {
  it('실제 단어로 잘못 읽어도 예문과 다르면 확인을 받는다', () => {
    const list = new WordList(['modem', 'modern', 'it', 'is', 'a', 'building', 'go', 'he', 'went', 'home', 'early']);
    const en = (w: string, ex: string) => toEntries([line(w, 0, 0), line('뜻', 300, 0), line(ex, 0, 50)], list).entries[0]!.en;
    expect(en('modem', 'It is a modern building.')).toMatchObject({ text: 'modem', uncertain: true, candidates: ['modern'] });
    expect(en('go', 'He went home early.').uncertain).toBe(false); // 불규칙 변화는 잘못이 아니다
  });
  it('없는 단어면 확인을 받고, 비슷한 모양을 먼저 제안한다. 스스로 바꾸지 않는다', () => {
    const e = toEntries([line('modem', 0, 0), line('현대의', 300, 0)], words).entries[0]!.en;
    expect(e).toMatchObject({ raw: 'modem', text: 'modem', uncertain: true });
    expect(e.candidates[0]).toBe('modern');
  });
  it('영어 모델이 다르게 읽으면 둘 다 후보로, 읽은 그대로는 남긴다', () => {
    const e = toEntries([line('candldate', 0, 0), line('지원자', 300, 0)], words).entries[0]!.en;
    const c = crossCheck(e, 'candidate', words);
    expect(c).toMatchObject({ raw: 'candldate', text: 'candidate', uncertain: true });
    expect(c.candidates).toContain('candldate');
    expect(crossCheck(c, 'candldate', words)).toBe(c);
  });
});
