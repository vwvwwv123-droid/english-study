import { describe, expect, it } from 'vitest';
import { attemptOf, lessonProgress, lessonQuestions, pickQuestions, skillAccuracy, wrongNote } from './part5';
import type { Attempt, Question, Skill } from './types';

const q = (id: string, skill: Skill = 'pos'): Question => ({
  id, target: { examPointId: 'ep.x' }, part: 5, skill, stem: 'The _____ of', choices: ['a', 'b', 'c', 'd'], answer: 1, explanation: '해설',
});
const at = (questionId: string, correct: boolean, time: string, cause?: Attempt['cause']): Attempt => ({
  id: questionId + time, userId: 'me', questionId, chosen: correct ? 1 : 0, correct, timeMs: 1000, at: time, ...(cause ? { cause } : {}),
});
const ids = (qs: Question[]) => qs.map((x) => x.id);

describe('Part 5 문제 고르기', () => {
  const qs = [q('q1'), q('q2'), q('q3'), q('q4')];

  it('틀린 문제 → 안 푼 문제 → 맞힌 문제(오래된 것부터) 순서', () => {
    const attempts = [at('q1', true, '2026-12-20T01:00:00Z'), at('q2', false, '2026-12-20T02:00:00Z', 'word'), at('q4', true, '2026-12-19T01:00:00Z')];
    expect(ids(pickQuestions(qs, attempts, 10))).toEqual(['q2', 'q3', 'q4', 'q1']);
  });
  it('n개까지만', () => {
    expect(pickQuestions(qs, [], 2)).toHaveLength(2);
    expect(pickQuestions(qs, [], 0)).toEqual([]);
  });
  it('틀렸다가 다시 맞히면 맨 뒤로', () => {
    const attempts = [at('q1', false, '2026-12-20T01:00:00Z', 'grammar'), at('q1', true, '2026-12-20T03:00:00Z')];
    expect(ids(pickQuestions(qs, attempts, 10)).at(-1)).toBe('q1');
  });
  it('안 푼 문제는 정답률이 낮은 skill 먼저', () => {
    const mixed = [q('p1', 'pos'), q('p2', 'pos'), q('t1', 'tense'), q('t2', 'tense')];
    const attempts = [at('p1', true, '2026-12-20T01:00:00Z'), at('t1', true, '2026-12-20T01:00:00Z'), at('t1', true, '2026-12-20T00:00:00Z')];
    // 둘 다 100%라 순서 그대로 → 정답률을 바꿔 본다
    const lowTense = [...attempts, at('t1', false, '2026-12-19T00:00:00Z', 'grammar')];
    expect(skillAccuracy(mixed, lowTense).get('tense')).toBeCloseTo(2 / 3);
    expect(ids(pickQuestions(mixed, lowTense, 1))).toEqual(['t2']);
  });
});

describe('오답 노트', () => {
  const qs = [q('q1'), q('q2'), q('q3')];
  it('마지막에 틀린 문제를 원인별로 모은다', () => {
    const note = wrongNote(qs, [at('q1', false, '2026-12-20T01:00:00Z', 'word'), at('q2', false, '2026-12-20T01:00:00Z', 'time')]);
    expect(ids(note.word)).toEqual(['q1']);
    expect(ids(note.time)).toEqual(['q2']);
    expect(note.grammar).toEqual([]);
  });
  it('다시 풀어 맞히면 빠진다', () => {
    const note = wrongNote(qs, [at('q1', false, '2026-12-20T01:00:00Z', 'word'), at('q1', true, '2026-12-20T02:00:00Z')]);
    expect(note.word).toEqual([]);
  });
  it('원인은 가장 최근에 틀린 기록을 따른다', () => {
    const note = wrongNote(qs, [at('q1', false, '2026-12-20T01:00:00Z', 'word'), at('q1', false, '2026-12-20T02:00:00Z', 'reading')]);
    expect(ids(note.reading)).toEqual(['q1']);
    expect(note.word).toEqual([]);
  });
});

describe('푼 기록', () => {
  const now = new Date('2026-12-21T00:00:00Z');
  it('맞히면 원인 없이 기록', () => {
    const a = attemptOf(q('q1'), 1, 1234.6, now, 'id1', 'me');
    expect(a).toMatchObject({ correct: true, timeMs: 1235, at: '2026-12-21T00:00:00.000Z' });
    expect(a.cause).toBeUndefined();
  });
  it('틀리면 원인이 있어야 한다', () => {
    expect(() => attemptOf(q('q1'), 0, 100, now, 'id1', 'me')).toThrow();
    expect(attemptOf(q('q1'), 0, 100, now, 'id1', 'me', 'grammar')).toMatchObject({ correct: false, cause: 'grammar' });
  });
});

describe('문법 강의별 문제 (F18)', () => {
  const g = (id: string, no: number): Question => ({ ...q(id, 'verb'), target: { lessonNo: no } });
  const qs = [q('p1'), g('a', 7), g('b', 7), g('c', 8)];
  it('그 강의 문제만 고른다', () => expect(lessonQuestions(qs, 7).map((x) => x.id)).toEqual(['a', 'b']));
  it('마지막에 푼 결과로 맞힌 수를 센다', () => {
    const at = (id: string, chosen: number, t: string) => attemptOf(q(id), chosen, 1, new Date(t), id + t, 'me', chosen === 1 ? undefined : 'grammar');
    const [l7, l8] = lessonProgress([{ no: 7, title: '', rule: '' }, { no: 8, title: '', rule: '' }], qs,
      [at('a', 1, '2026-12-23T01:00:00Z'), at('a', 0, '2026-12-23T02:00:00Z'), at('b', 1, '2026-12-23T01:00:00Z')]);
    expect(l7).toMatchObject({ total: 2, tried: 2, right: 1 });
    expect(l8).toMatchObject({ total: 1, tried: 0, right: 0 });
  });
});
