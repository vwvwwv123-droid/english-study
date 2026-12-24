import { describe, expect, it } from 'vitest';
import { fromRow, remoteCardWins, remoteSettingsWin, toRow } from './sync';
import type { Card, Settings } from './types';

const card = (over: Partial<Card> = {}): Card => ({
  id: 'w1.en-ko', userId: 'local', userWordId: 'w1', kind: 'en-ko', stability: 1, difficulty: 5, due: '2026-12-22T00:00:00.000Z', reps: 1, lapses: 0, ...over,
});

describe('기기 기록 ↔ 서버 행', () => {
  it('보낼 때는 user_id를 빼고, 비어 있는 값은 null로', () => {
    const row = toRow('user_word', { id: 'w1', userId: 'local', senseId: 'order.n.1', addedAt: '2026-12-21T00:00:00.000Z' });
    expect(row).toEqual({ id: 'w1', sense_id: 'order.n.1', custom_text: null, custom_ko: null, source_passage_id: null, source_sentence_no: null, added_at: '2026-12-21T00:00:00.000Z' });
    expect(row).not.toHaveProperty('user_id');
  });

  it('받을 때는 기기 사용자로 바꾸고, 서버 시각 꼴을 기기 꼴(…Z)로 맞춘다', () => {
    const rec = fromRow('card', { id: 'w1.en-ko', user_id: 'uuid', user_word_id: 'w1', kind: 'en-ko', stability: 1, difficulty: 5,
      due: '2026-12-22T00:00:00+00:00', reps: 1, lapses: 0, last_reviewed_at: null, server_at: '2026-12-21T01:00:00+00:00' }, 'local');
    expect(rec).toEqual(card());
  });

  it('왕복해도 같다 (설정의 글씨체 포함)', () => {
    const s: Settings = { userId: 'local', dailyReviews: 30, dailyPassages: 1, dailyPart5: 10, targetScore: 800, targetDate: '2027-03-20',
      fonts: { word: 'atkinson' }, updatedAt: '2026-12-21T00:00:00.000Z' };
    expect(fromRow('settings', toRow('settings', s), 'local')).toEqual(s);
  });

  it('서버에서 지운 단어는 deletedAt이 붙는다', () => {
    expect(fromRow('user_word', { id: 'w1', added_at: '2026-12-21T00:00:00Z', deleted_at: '2026-12-21T02:00:00Z' }, 'local'))
      .toMatchObject({ id: 'w1', deletedAt: '2026-12-21T02:00:00.000Z' });
  });
});

describe('둘이 다를 때 고르기', () => {
  it('카드: 더 최근에 복습한 쪽', () => {
    const older = card({ lastReviewedAt: '2026-12-20T00:00:00.000Z' });
    const newer = card({ lastReviewedAt: '2026-12-21T00:00:00.000Z' });
    expect(remoteCardWins(older, newer)).toBe(true);
    expect(remoteCardWins(newer, older)).toBe(false);
    expect(remoteCardWins(undefined, older)).toBe(true);
    // 복습한 적 없는 카드(빈 값)는 복습한 카드를 이기지 못한다
    expect(remoteCardWins(older, card())).toBe(false);
    expect(remoteCardWins(card(), older)).toBe(true);
  });

  it('카드: 완전히 같으면 그대로 두고, id만 다르면 두 기기가 같은 쪽을 고른다', () => {
    expect(remoteCardWins(card(), card())).toBe(false);
    const a = card({ id: 'a' });
    const b = card({ id: 'b' });
    expect(remoteCardWins(a, b)).not.toBe(remoteCardWins(b, a));
  });

  it('설정: 나중에 저장한 쪽', () => {
    const s = (updatedAt: string): Settings => ({ userId: 'local', dailyReviews: 30, dailyPassages: 1, dailyPart5: 10, updatedAt });
    expect(remoteSettingsWin(s('2026-12-20T00:00:00Z'), s('2026-12-21T00:00:00Z'))).toBe(true);
    expect(remoteSettingsWin(s('2026-12-21T00:00:00Z'), s('2026-12-20T00:00:00Z'))).toBe(false);
  });
});

describe('예문 칸 (003 SQL)', () => {
  it('예문이 있을 때만 보내서, 서버에 칸이 없어도 다른 단어는 올라간다', () => {
    const w = { id: 'a', customText: 'x', customKo: 'y', addedAt: '2026-12-24T00:00:00.000Z' };
    expect(toRow('user_word', w)).not.toHaveProperty('custom_example');
    const row = toRow('user_word', { ...w, customExample: 'An x.' });
    expect(row).toMatchObject({ custom_example: 'An x.' });
    expect(fromRow('user_word', row, 'local')).toMatchObject({ customExample: 'An x.' });
  });
});
