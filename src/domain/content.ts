// 콘텐츠 원본(content-src)을 앱용 데이터로 바꾸고, 규칙에 맞는지 검사한다 (설계 6장, N5).
// 화면·파일과 무관한 순수 함수라서 테스트할 수 있다. 파일 읽기·쓰기는 scripts/build-content.ts가 한다.
import { buildLemmaIndex, findLexemes } from './lemma';
import type { Cefr, ExamPoint, Form, Genre, Lesson, Lexeme, Passage, Question, Sense, Sentence, Token, WordFamilyMember } from './types';

export interface DictionarySource {
  lexemes: Lexeme[];
  forms: Form[];
  senses: Sense[];
  families: WordFamilyMember[];
}

/** 원본에서 문장 안 단어 하나에 뜻을 붙이는 방식. 같은 단어가 두 번 나오면 occurrence(1부터)로 구분 */
export interface WordMark {
  text: string;
  sense: string;
  occurrence?: number;
}

export interface PassageSource {
  id: string;
  title: string;
  level: Cefr;
  genre: Genre;
  topic: string;
  source: string;
  license: string;
  sentences: { text: string; ko: string; chunks?: string[]; words: WordMark[] }[];
}

const GENRES: Genre[] = ['email', 'notice', 'ad', 'article', 'chat'];

function duplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) (seen.has(id) ? dup : seen).add(id);
  return [...dup];
}

export function checkDictionary(d: DictionarySource): string[] {
  const errors: string[] = [];
  const lexIds = new Set(d.lexemes.map((l) => l.id));
  for (const id of duplicates(d.lexemes.map((l) => l.id))) errors.push(`단어 id 중복: ${id}`);
  for (const id of duplicates(d.senses.map((s) => s.id))) errors.push(`뜻 id 중복: ${id}`);
  for (const l of d.lexemes) {
    if (l.id !== `${l.lemma}.${l.pos}`) errors.push(`단어 id는 "기본형.품사": ${l.id}`);
  }
  for (const s of d.senses) {
    if (!lexIds.has(s.lexemeId)) errors.push(`뜻 ${s.id}: 없는 단어 ${s.lexemeId}`);
    if (!s.id.startsWith(s.lexemeId + '.')) errors.push(`뜻 id는 "단어id.번호": ${s.id}`);
    if (!s.ko.trim()) errors.push(`뜻 ${s.id}: 한국어 뜻이 비어 있음`);
  }
  for (const f of d.forms) if (!lexIds.has(f.lexemeId)) errors.push(`변형 ${f.form}: 없는 단어 ${f.lexemeId}`);
  for (const m of d.families) if (!lexIds.has(m.lexemeId)) errors.push(`단어 가족 ${m.familyId}: 없는 단어 ${m.lexemeId}`);
  return errors;
}

/** 문장에서 단어(word)가 n번째로 나오는 위치. 단어 경계로만 찾는다 (order가 border 안에서 잡히지 않게). */
export function findWord(sentence: string, word: string, occurrence = 1): number {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![A-Za-z])${escaped}(?![A-Za-z])`, 'g');
  let n = 0;
  for (const m of sentence.matchAll(re)) {
    n += 1;
    if (n === occurrence) return m.index;
  }
  return -1;
}

export function countWords(text: string): number {
  return (text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) ?? []).length;
}

export function compilePassage(src: PassageSource, d: DictionarySource): { passage: Passage; errors: string[] } {
  const errors: string[] = [];
  const at = (msg: string) => errors.push(`글 ${src.id}: ${msg}`);
  if (!src.source.trim()) at('출처(source)가 비어 있음');
  if (!src.license.trim()) at('라이선스(license)가 비어 있음');
  if (!GENRES.includes(src.genre)) at(`글 종류가 잘못됨: ${src.genre}`);

  const senses = new Map(d.senses.map((s) => [s.id, s]));
  const index = buildLemmaIndex(d.lexemes, d.forms);
  const sentences: Sentence[] = src.sentences.map((s, i) => {
    const no = i + 1;
    if (!s.ko.trim()) at(`${no}번 문장: 해석이 비어 있음`);
    const tokens: Token[] = [];
    for (const w of s.words) {
      const start = findWord(s.text, w.text, w.occurrence ?? 1);
      const sense = senses.get(w.sense);
      if (start < 0) at(`${no}번 문장: "${w.text}"를 문장에서 못 찾음`);
      else if (!sense) at(`${no}번 문장: 없는 뜻 ${w.sense}`);
      else if (!findLexemes(w.text, index).includes(sense.lexemeId)) {
        at(`${no}번 문장: "${w.text}"는 ${sense.lexemeId}의 모양이 아님 (변형 목록에 추가 필요?)`);
      } else tokens.push({ start, end: start + w.text.length, senseId: w.sense });
    }
    tokens.sort((a, b) => a.start - b.start);
    for (let k = 1; k < tokens.length; k++) {
      if (tokens[k]!.start < tokens[k - 1]!.end) at(`${no}번 문장: 낱말 자리가 겹침`);
    }
    return { no, text: s.text, ko: s.ko, ...(s.chunks ? { chunks: s.chunks } : {}), tokens };
  });

  const passage: Passage = {
    id: src.id, title: src.title, level: src.level, genre: src.genre, topic: src.topic,
    source: src.source, license: src.license,
    wordCount: sentences.reduce((n, s) => n + countWords(s.text), 0),
    sentences,
  };
  return { passage, errors };
}

/** 문법 원본: 강의와 강의별 문제 (content-src/grammar.json) */
export interface GrammarSource {
  source: string;
  license: string;
  lessons: Lesson[];
  questions: Question[];
}

/** Part 5 원본: 출제 포인트와 문제 (content-src/part5.json) */
export interface Part5Source {
  source: string;
  license: string;
  examPoints: ExamPoint[];
  questions: Question[];
}

/**
 * Part 5 검사. 문제 하나하나의 규칙(checkQuestion)에 더해
 * - 출제 포인트가 사전에 있는 단어를 가리키는지
 * - 품사 자리 문제의 보기가 모두 그 단어 가족(변형 포함)인지
 */
export function checkPart5(src: Part5Source, d: DictionarySource): string[] {
  const errors: string[] = [];
  if (!src.source.trim()) errors.push('Part 5: 출처(source)가 비어 있음');
  if (!src.license.trim()) errors.push('Part 5: 라이선스(license)가 비어 있음');
  for (const id of duplicates(src.examPoints.map((e) => e.id))) errors.push(`출제 포인트 id 중복: ${id}`);
  for (const id of duplicates(src.questions.map((q) => q.id))) errors.push(`문제 id 중복: ${id}`);

  const lexIds = new Set(d.lexemes.map((l) => l.id));
  const points = new Map(src.examPoints.map((e) => [e.id, e]));
  const index = buildLemmaIndex(d.lexemes, d.forms);
  for (const e of src.examPoints) if (!lexIds.has(e.lexemeId)) errors.push(`출제 포인트 ${e.id}: 없는 단어 ${e.lexemeId}`);

  for (const q of src.questions) {
    errors.push(...checkQuestion(q));
    if (!q.stem.includes('_____')) errors.push(`문제 ${q.id}: 빈칸(_____)이 없음`);
    if (!('examPointId' in q.target)) continue;
    const e = points.get(q.target.examPointId);
    if (!e) { errors.push(`문제 ${q.id}: 없는 출제 포인트 ${q.target.examPointId}`); continue; }
    if (e.type !== 'pos-slot') continue;
    const family = familyOf(e.lexemeId, d.families);
    if (family.size === 0) { errors.push(`문제 ${q.id}: ${e.lexemeId}의 단어 가족이 사전에 없음`); continue; }
    for (const c of q.choices) {
      if (!findLexemes(c, index).some((id) => family.has(id))) errors.push(`문제 ${q.id}: 보기 "${c}"가 ${e.lexemeId} 가족이 아님 (사전·변형 목록 확인)`);
    }
  }
  return errors;
}

/** 문법 문제 검사 (F18): 모든 문제가 있는 강의를 가리키고, 문제 없는 강의가 없어야 한다 */
export function checkGrammar(src: GrammarSource): string[] {
  const errors: string[] = [];
  if (!src.source.trim()) errors.push('문법: 출처(source)가 비어 있음');
  if (!src.license.trim()) errors.push('문법: 라이선스(license)가 비어 있음');
  for (const no of duplicates(src.lessons.map((l) => String(l.no)))) errors.push(`강의 번호 중복: ${no}`);
  for (const id of duplicates(src.questions.map((q) => q.id))) errors.push(`문제 id 중복: ${id}`);
  const used = new Set<number>();
  const nos = new Set(src.lessons.map((l) => l.no));
  for (const q of src.questions) {
    errors.push(...checkQuestion(q));
    if (!q.stem.includes('_____')) errors.push(`문제 ${q.id}: 빈칸(_____)이 없음`);
    if (!q.ko?.trim()) errors.push(`문제 ${q.id}: 해석이 비어 있음`);
    if (!('lessonNo' in q.target) || !nos.has(q.target.lessonNo)) errors.push(`문제 ${q.id}: 없는 강의를 가리킴`);
    else used.add(q.target.lessonNo);
  }
  for (const l of src.lessons) if (!used.has(l.no)) errors.push(`${l.no}강: 문제가 없음`);
  return errors;
}

/** 단어가 속한 가족의 단어 id 모음 (자기 자신 포함). 가족이 없으면 빈 모음 */
export function familyOf(lexemeId: string, families: WordFamilyMember[]): Set<string> {
  const ids = new Set(families.filter((m) => m.lexemeId === lexemeId).map((m) => m.familyId));
  return new Set(families.filter((m) => ids.has(m.familyId)).map((m) => m.lexemeId));
}

export function checkQuestion(q: Question): string[] {
  const errors: string[] = [];
  if (q.choices.length < 2) errors.push(`문제 ${q.id}: 보기가 2개 미만`);
  if (new Set(q.choices).size !== q.choices.length) errors.push(`문제 ${q.id}: 같은 보기가 두 번 나옴`);
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) errors.push(`문제 ${q.id}: 정답 번호가 보기 밖`);
  if (!q.explanation.trim()) errors.push(`문제 ${q.id}: 해설이 비어 있음`);
  return errors;
}
