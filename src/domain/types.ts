// 데이터 모델 — 설계 문서 4장(docs/설계.md)을 그대로 옮긴 것.
// 설계를 바꾸면 이 파일도 같이 바꾼다.

// ===== 콘텐츠: 모두가 같은 읽기 전용 데이터 =====

export type Pos = 'n' | 'v' | 'adj' | 'adv' | 'prep' | 'conj' | 'pron' | 'det';
export type Cefr = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

/** 사전에 올라가는 단어 하나 (예: go). id는 "lemma.pos" (예: "go.v") */
export interface Lexeme {
  id: string;
  lemma: string;
  pos: Pos;
  ipa?: string;
  level: Cefr;
  freqRank?: number;
  tags: string[]; // 예: ["toeic"]
}

/** 글에 실제로 나오는 모양 → 기본형 (예: went → go.v) */
export interface Form {
  form: string;
  lexemeId: string;
}

/** 단어의 뜻 하나. id는 "lemma.pos.번호" (예: "order.n.1"). 한 번 정하면 바꾸지 않는다. */
export interface Sense {
  id: string;
  lexemeId: string;
  ko: string;
  enDef?: string;
  example?: string;
}

/** 단어 가족 (success · succeed · successful · successfully) */
export interface WordFamilyMember {
  familyId: string;
  lexemeId: string;
}

export type Genre = 'email' | 'notice' | 'ad' | 'article' | 'chat';

/** 글 안의 낱말 자리. 문장 text의 [start, end) 글자가 senseId 뜻으로 쓰였다. */
export interface Token {
  start: number;
  end: number;
  senseId: string;
}

export interface Sentence {
  no: number;
  text: string;
  ko: string;
  chunks?: string[]; // 끊어 읽기
  tokens: Token[];
}

export interface Passage {
  id: string;
  title: string;
  level: Cefr;
  genre: Genre;
  topic: string;
  wordCount: number;
  source: string;
  license: string;
  sentences: Sentence[];
}

export type ExamPointType = 'pos-slot' | 'confusable' | 'collocation' | 'paraphrase';

export interface ExamPoint {
  id: string;
  lexemeId: string;
  exam: 'TOEIC';
  part: 5 | 6 | 7;
  type: ExamPointType;
  note: string;
}

export type Skill =
  | 'pos' | 'verb' | 'number' | 'tense' | 'prep' | 'vocab' | 'collocation' | 'paraphrase' | 'conj' | 'pronoun' | 'comprehension';

export interface Question {
  id: string;
  target: { passageId: string } | { examPointId: string } | { lessonNo: number };
  part: 5 | 6 | 7;
  skill: Skill;
  stem: string;
  choices: string[];
  answer: number; // choices의 번호 (0부터)
  explanation: string;
  ko?: string; // 문장 해석 (채점 뒤에 보여 준다)
}

/** 영어공부 노트의 문법 강의 하나. 마친 강의만 넣는다 (D19) */
export interface Lesson {
  no: number;
  title: string;
  rule: string; // 한 줄 규칙
}

// ===== 사용자: 사람마다 다른 데이터 (모두 userId를 가진다) =====

export interface UserWord {
  id: string; // 기기에서 만든 UUID
  userId: string;
  senseId?: string; // 직접 입력해서 사전에 없으면 비움
  customText?: string;
  customKo?: string;
  customExample?: string; // 사진에서 읽은 예문 (D21)
  customExampleKo?: string;
  sourcePassageId?: string;
  sourceSentenceNo?: number;
  addedAt: string; // ISO 날짜
}

/** 사진에서 읽은 기록 한 번. "읽은 그대로"와 "담은 값"을 나란히 남겨 잘못 읽은 것을 나중에 찾는다 (D21) */
export interface ScanRecord {
  id: string;
  userId: string;
  at: string;
  rawLines: string[];
  /** 읽은 그대로와 달라진 칸만 */
  edits: { raw: string; final: string }[];
  added: number;
  photo?: Blob; // 「사진도 남기기」를 켰을 때만
}

export type CardKind = 'en-ko' | 'ko-en' | 'listen';

/** 복습 카드. 일정 열은 reviewLog로 다시 계산할 수 있는 요약이다 (D3). */
export interface Card {
  id: string;
  userId: string;
  userWordId: string;
  kind: CardKind;
  stability: number;
  difficulty: number;
  due: string;
  reps: number;
  lapses: number;
  lastReviewedAt?: string; // 마지막 복습 시각. FSRS가 지난 날 수를 계산할 때 쓴다
}

export type Rating = 1 | 2 | 3 | 4; // 몰라요 / 어려움 / 알아요 / 쉬움

/** 복습 한 번. 추가만 한다 (D3). */
export interface ReviewLog {
  id: string;
  userId: string;
  cardId: string;
  rating: Rating;
  quizType: string;
  answerMs: number;
  reviewedAt: string;
}

export type WrongCause = 'word' | 'grammar' | 'reading' | 'time';

/** 문제 한 번 푼 기록. 추가만 한다 (D3). */
export interface Attempt {
  id: string;
  userId: string;
  questionId: string;
  chosen: number;
  correct: boolean;
  cause?: WrongCause; // 틀렸을 때만
  timeMs: number;
  at: string;
}

/** 글에서 단어를 한 번 누른 기록. 뜻이 미리 짝지어진 자리면 senseId가 있다. */
export interface LookupLog {
  id: string;
  userId: string;
  word: string; // 누른 글자 그대로 (예: "shipped")
  senseId?: string;
  passageId: string;
  sentenceNo: number;
  at: string;
}

export interface ReadingLog {
  id: string;
  userId: string;
  passageId: string;
  startedAt: string;
  finishedAt?: string;
  lookups: number;
  score?: number;
}

/** 설정. 사용자 한 명당 하나 (D12). */
export interface Settings {
  /** 영어 글씨체, 화면 영역별 (D15). 비우면 기본값 */
  fonts?: Partial<Record<'reading' | 'word' | 'question', 'exam' | 'source-serif' | 'literata' | 'inter' | 'atkinson'>>;
  userId: string;
  targetScore?: number; // 10~990, 5점 단위
  targetDate?: string; // YYYY-MM-DD
  dailyReviews: number;
  dailyPassages: number;
  dailyPart5: number;
  updatedAt: string;
}
