// 복습 퀴즈 2종: 뜻 고르기, 원래 문장 빈칸 (F6). 뜻을 먼저 보여 주지 않고 떠올리게 한다.
import type { Card, Sentence } from './types';

export type QuizType = 'meaning' | 'blank';

export interface MeaningQuiz {
  type: 'meaning';
  choices: string[];
  answer: number; // choices의 번호
}

export interface BlankQuiz {
  type: 'blank';
  before: string; // 빈칸 앞
  after: string; // 빈칸 뒤
  answer: string; // 글에 나온 모양 그대로 (예: shipped)
}

export type Quiz = MeaningQuiz | BlankQuiz;

/** 뜻 고르기: 정답 + 다른 뜻 최대 3개, 섞어서 */
export function meaningQuiz(ko: string, others: string[], rand: () => number = Math.random): MeaningQuiz {
  const pool = [...new Set(others.map((o) => o.trim()))].filter((o) => o && o !== ko.trim());
  shuffle(pool, rand);
  const choices = pool.slice(0, 3);
  const answer = Math.floor(rand() * (choices.length + 1));
  choices.splice(answer, 0, ko);
  return { type: 'meaning', choices, answer };
}

/** 원래 문장 빈칸: 담을 때의 문장에서 그 뜻으로 쓰인 자리를 비운다. 자리가 없으면 undefined */
export function blankQuiz(sentence: Sentence, senseId: string): BlankQuiz | undefined {
  const t = sentence.tokens.find((k) => k.senseId === senseId);
  if (!t) return undefined;
  return { type: 'blank', before: sentence.text.slice(0, t.start), after: sentence.text.slice(t.end), answer: sentence.text.slice(t.start, t.end) };
}

/** 내가 담은 예문의 빈칸. 모양이 바뀐 것도 찾는다 (negotiate → negotiated). 못 찾으면 undefined */
export function blankFromExample(example: string, word: string): BlankQuiz | undefined {
  const [first = '', ...rest] = word.trim().split(/\s+/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!first) return undefined;
  const stem = [`${first}(?:s|es|d|ed|ing)?`];
  if (/e$/.test(first)) stem.push(`${first.slice(0, -1)}ing`);
  if (/y$/.test(first)) stem.push(`${first.slice(0, -1)}(?:ies|ied)`);
  if (/[^aeiou][aeiou][bdglmnprt]$/.test(first)) stem.push(`${first}${first.slice(-1)}(?:ed|ing)`);
  const m = new RegExp(`\\b${[`(?:${stem.join('|')})`, ...rest].join('\\s+')}\\b`, 'i').exec(example);
  return m ? { type: 'blank', before: example.slice(0, m.index), after: example.slice(m.index + m[0].length), answer: m[0] } : undefined;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');

export function checkBlank(q: BlankQuiz, input: string): boolean {
  return norm(input) === norm(q.answer);
}

/** 처음엔 뜻 고르기, 한 번 본 뒤로는 빈칸과 번갈아 (빈칸을 만들 수 있을 때만) */
export function pickQuizType(card: Card, canBlank: boolean): QuizType {
  if (!canBlank || card.reps === 0) return 'meaning';
  return card.reps % 2 === 1 ? 'blank' : 'meaning';
}

function shuffle<T>(a: T[], rand: () => number): void {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
}
