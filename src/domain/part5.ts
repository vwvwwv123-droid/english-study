// Part 5 문제 고르기·오답 노트 (설계 5장 "오늘 할 일", "문제 풀기"). 기록(attempt)만 보고 계산한다.
import type { Attempt, Lesson, Question, Skill, WrongCause } from './types';

/** 문제마다 가장 최근에 푼 기록 */
export function lastAttempts(attempts: Attempt[]): Map<string, Attempt> {
  const last = new Map<string, Attempt>();
  for (const a of attempts) {
    const prev = last.get(a.questionId);
    if (!prev || a.at >= prev.at) last.set(a.questionId, a);
  }
  return last;
}

/** skill별 정답률 (0~1). 한 번도 안 푼 skill은 없음 */
export function skillAccuracy(questions: Question[], attempts: Attempt[]): Map<Skill, number> {
  const skillOf = new Map(questions.map((q) => [q.id, q.skill]));
  const count = new Map<Skill, { ok: number; all: number }>();
  for (const a of attempts) {
    const s = skillOf.get(a.questionId);
    if (!s) continue;
    const c = count.get(s) ?? { ok: 0, all: 0 };
    c.all += 1;
    if (a.correct) c.ok += 1;
    count.set(s, c);
  }
  return new Map([...count].map(([s, c]) => [s, c.ok / c.all]));
}

/**
 * 풀 문제 n개. 순서:
 * 1. 마지막에 틀린 문제 (오답 다시)
 * 2. 안 푼 문제 — 정답률이 낮은 skill 먼저 (안 푼 skill은 0으로 본다)
 * 3. 맞힌 문제 — 오래전에 푼 것부터
 */
export function pickQuestions(questions: Question[], attempts: Attempt[], n: number, rand: () => number = Math.random): Question[] {
  const last = lastAttempts(attempts);
  const acc = skillAccuracy(questions, attempts);
  const wrong: Question[] = [];
  const fresh: Question[] = [];
  const solved: Question[] = [];
  for (const q of questions) {
    const a = last.get(q.id);
    (!a ? fresh : a.correct ? solved : wrong).push(q);
  }
  const byLast = (q: Question) => last.get(q.id)!.at;
  wrong.sort((a, b) => byLast(a).localeCompare(byLast(b)));
  shuffle(fresh, rand);
  fresh.sort((a, b) => (acc.get(a.skill) ?? 0) - (acc.get(b.skill) ?? 0)); // 안정 정렬: 같은 skill 안에서는 섞인 순서
  solved.sort((a, b) => byLast(a).localeCompare(byLast(b)));
  return [...wrong, ...fresh, ...solved].slice(0, Math.max(0, n));
}

/** 오답 노트: 마지막에 틀린 문제를 원인별로. 다시 풀어 맞히면 빠진다 */
export function wrongNote(questions: Question[], attempts: Attempt[]): Record<WrongCause, Question[]> {
  const last = lastAttempts(attempts);
  const note: Record<WrongCause, Question[]> = { word: [], grammar: [], reading: [], time: [] };
  for (const q of questions) {
    const a = last.get(q.id);
    if (a && !a.correct) note[a.cause ?? 'grammar'].push(q);
  }
  return note;
}

/** 강의 하나의 문제 */
export function lessonQuestions(questions: Question[], no: number): Question[] {
  return questions.filter((q) => 'lessonNo' in q.target && q.target.lessonNo === no);
}

/** 강의마다 문제 수와, 마지막에 맞힌 문제 수 */
export function lessonProgress(lessons: Lesson[], questions: Question[], attempts: Attempt[]): { lesson: Lesson; total: number; right: number; tried: number }[] {
  const last = lastAttempts(attempts);
  return lessons.map((lesson) => {
    const qs = lessonQuestions(questions, lesson.no);
    return { lesson, total: qs.length, tried: qs.filter((q) => last.has(q.id)).length, right: qs.filter((q) => last.get(q.id)?.correct).length };
  });
}

/** 문제 한 번 푼 기록 (추가만, D3). 틀렸으면 원인이 있어야 한다 */
export function attemptOf(
  q: Question, chosen: number, timeMs: number, now: Date, id: string, userId: string, cause?: WrongCause,
): Attempt {
  const correct = chosen === q.answer;
  if (!correct && !cause) throw new Error('틀린 문제는 원인을 골라야 합니다');
  return {
    id, userId, questionId: q.id, chosen, correct, timeMs: Math.max(0, Math.round(timeMs)), at: now.toISOString(),
    ...(correct ? {} : { cause }),
  };
}

function shuffle<T>(a: T[], rand: () => number): void {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
}
