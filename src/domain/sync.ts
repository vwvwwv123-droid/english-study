// 동기화 규칙 (M5, 설계 D17). 기기 기록 ↔ 서버 행 바꾸기, 둘이 다를 때 어느 쪽을 남길지.
import type { Card, Settings } from './types';

/** 서버로 보내는 표. 순서대로 보내고 받는다 (단어 → 카드 → 기록) */
export const SYNC_TABLES = ['user_word', 'card', 'review_log', 'lookup_log', 'attempt', 'reading_log', 'settings'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/** 추가만 하는 기록 (D3). 서버에 같은 id가 있으면 건드리지 않는다 */
export const APPEND_ONLY: ReadonlySet<SyncTable> = new Set(['review_log', 'lookup_log', 'attempt', 'reading_log']);

/** 보낼 목록 한 줄. rev는 "이 줄이 언제 다시 쓰였나" 표시 — 보내는 동안 또 바뀌면 지우지 않으려고 */
export interface OutboxEntry {
  table: SyncTable;
  id: string;
  op: 'put' | 'delete';
  rev: string;
}

export type Row = Record<string, unknown>;

/** [기기 이름, 서버 이름, 시각인가] */
type Field = [string, string, boolean?];
const FIELDS: Record<SyncTable, Field[]> = {
  user_word: [['id', 'id'], ['senseId', 'sense_id'], ['customText', 'custom_text'], ['customKo', 'custom_ko'],
    ['customExample', 'custom_example'], ['customExampleKo', 'custom_example_ko'],
    ['sourcePassageId', 'source_passage_id'], ['sourceSentenceNo', 'source_sentence_no'], ['addedAt', 'added_at', true]],
  card: [['id', 'id'], ['userWordId', 'user_word_id'], ['kind', 'kind'], ['stability', 'stability'], ['difficulty', 'difficulty'],
    ['due', 'due', true], ['reps', 'reps'], ['lapses', 'lapses'], ['lastReviewedAt', 'last_reviewed_at', true]],
  review_log: [['id', 'id'], ['cardId', 'card_id'], ['rating', 'rating'], ['quizType', 'quiz_type'], ['answerMs', 'answer_ms'],
    ['reviewedAt', 'reviewed_at', true]],
  lookup_log: [['id', 'id'], ['word', 'word'], ['senseId', 'sense_id'], ['passageId', 'passage_id'], ['sentenceNo', 'sentence_no'], ['at', 'at', true]],
  attempt: [['id', 'id'], ['questionId', 'question_id'], ['chosen', 'chosen'], ['correct', 'correct'], ['cause', 'cause'],
    ['timeMs', 'time_ms'], ['at', 'at', true]],
  reading_log: [['id', 'id'], ['passageId', 'passage_id'], ['startedAt', 'started_at', true], ['finishedAt', 'finished_at', true],
    ['lookups', 'lookups'], ['score', 'score']],
  settings: [['targetScore', 'target_score'], ['targetDate', 'target_date'], ['dailyReviews', 'daily_reviews'],
    ['dailyPassages', 'daily_passages'], ['dailyPart5', 'daily_part5'], ['fonts', 'fonts'], ['updatedAt', 'updated_at', true]],
};

/** 나중에 더한 열. 값이 있을 때만 보내서, 서버에 003 SQL을 아직 실행하지 않아도 다른 단어는 그대로 올라간다 */
const ONLY_IF_SET: ReadonlySet<string> = new Set(['customExample', 'customExampleKo']);

/** 기기 기록 → 서버 행. user_id는 보내지 않는다 (서버가 로그인한 사람으로 채운다) */
export function toRow(table: SyncTable, rec: object): Row {
  const r = rec as Record<string, unknown>;
  const row: Row = {};
  for (const [local, remote] of FIELDS[table]) {
    if (ONLY_IF_SET.has(local) && r[local] === undefined) continue;
    row[remote] = r[local] ?? (local === 'fonts' ? {} : null);
  }
  return row;
}

const iso = (v: unknown) => new Date(v as string).toISOString();

/** 서버 행 → 기기 기록. 서버의 "2026-12-21T00:00:00+00:00" 꼴 시각은 기기와 같은 "…Z" 꼴로 맞춘다.
 *  user_word가 지워졌으면 deletedAt이 붙는다. */
export function fromRow(table: SyncTable, row: Row, userId: string): Record<string, unknown> {
  const rec: Record<string, unknown> = { userId };
  for (const [local, remote, isTime] of FIELDS[table]) {
    const v = row[remote];
    if (v === null || v === undefined) continue;
    rec[local] = isTime ? iso(v) : v;
  }
  if (table === 'user_word' && row.deleted_at) rec.deletedAt = iso(row.deleted_at);
  return rec;
}

/** 같은 카드가 두 기기에서 다르게 바뀌었을 때: 더 최근에 복습한 쪽, 같으면 복습 횟수가 많은 쪽, 그래도 같으면 id 순.
 *  두 기기가 같은 규칙으로 고르므로 결국 같은 카드가 남는다. */
export function remoteCardWins(local: Card | undefined, remote: Card): boolean {
  if (!local) return true;
  // 한 칸씩 비교한다 (문자열로 이어 붙이면 "복습 안 함(빈 값)"이 날짜보다 뒤로 정렬되는 문제가 있었다)
  const lr = local.lastReviewedAt ?? '', rr = remote.lastReviewedAt ?? '';
  if (rr !== lr) return rr > lr;
  if (remote.reps !== local.reps) return remote.reps > local.reps;
  return remote.id > local.id;
}

/** 설정: 나중에 저장한 쪽 */
export function remoteSettingsWin(local: Settings | undefined, remote: Settings): boolean {
  return !local || remote.updatedAt > local.updatedAt;
}
