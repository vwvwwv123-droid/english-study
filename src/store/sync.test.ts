import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { APPEND_ONLY, type Row, type SyncTable } from '../domain/sync';
import type { Card, ReviewLog, UserWord } from '../domain/types';
import { openLocalDb, type LocalDb } from './local-db';
import type { Remote } from './remote';
import { syncOnce } from './sync';

/** 메모리 속 가짜 서버. 진짜 서버처럼 받은 시각(server_at)을 매기고, 기록은 같은 id를 다시 받아도 그대로 둔다 */
class FakeServer implements Remote {
  rows = new Map<string, Map<string, Row>>();
  offline = false;
  private tick = 0;
  private stamp() {
    return new Date(Date.UTC(2026, 11, 21) + ++this.tick * 1000).toISOString().replace('.000Z', '+00:00');
  }
  table(t: SyncTable) {
    if (!this.rows.has(t)) this.rows.set(t, new Map());
    return this.rows.get(t)!;
  }
  private check() {
    if (this.offline) throw new Error('fetch failed');
  }
  async upsert(t: SyncTable, rows: Row[]) {
    this.check();
    for (const r of rows) {
      const key = t === 'settings' ? 'me' : (r.id as string);
      const old = this.table(t).get(key);
      if (old && APPEND_ONLY.has(t)) continue;
      this.table(t).set(key, { ...old, ...r, user_id: 'me', server_at: this.stamp() });
    }
  }
  async markDeleted(t: 'user_word', ids: string[], at: string) {
    this.check();
    for (const id of ids) {
      const old = this.table(t).get(id);
      if (old) this.table(t).set(id, { ...old, deleted_at: at, server_at: this.stamp() });
    }
  }
  async pull(t: SyncTable, since: string | null) {
    this.check();
    return [...this.table(t).values()]
      .filter((r) => !since || Date.parse(r.server_at as string) >= Date.parse(since))
      .sort((a, b) => Date.parse(a.server_at as string) - Date.parse(b.server_at as string));
  }
}

const word = (id: string): UserWord => ({ id, userId: 'local', senseId: 'order.n.1', addedAt: '2026-12-21T00:00:00.000Z' });
const card = (w: string, over: Partial<Card> = {}): Card => ({
  id: w + '.en-ko', userId: 'local', userWordId: w, kind: 'en-ko', stability: 0, difficulty: 0, due: '2026-12-21T00:00:00.000Z', reps: 0, lapses: 0, ...over,
});
const log = (id: string, cardId: string, at: string): ReviewLog => ({ id, userId: 'local', cardId, rating: 3, quizType: 'meaning', answerMs: 900, reviewedAt: at });
const device = (): Promise<LocalDb> => openLocalDb(new IDBFactory());

describe('동기화 (폰 ↔ 서버 ↔ PC)', () => {
  it('폰에서 담고 복습한 것이 PC에 보인다', async () => {
    const server = new FakeServer();
    const [phone, pc] = await Promise.all([device(), device()]);
    await phone.addUserWord(word('w1'));
    await phone.addCards([card('w1')]);
    await phone.saveReview(card('w1', { reps: 1, lastReviewedAt: '2026-12-21T05:00:00.000Z' }), log('r1', 'w1.en-ko', '2026-12-21T05:00:00.000Z'));
    await phone.addAttempt({ id: 'a1', userId: 'local', questionId: 'q5.001', chosen: 0, correct: false, cause: 'grammar', timeMs: 5000, at: '2026-12-21T05:01:00.000Z' });

    expect(await syncOnce(phone, server)).toMatchObject({ pushed: 4 });
    expect(await phone.countOutbox()).toBe(0);

    await syncOnce(pc, server);
    expect((await pc.listUserWords('local')).map((w) => w.id)).toEqual(['w1']);
    expect(await pc.listCards('local')).toEqual([card('w1', { reps: 1, lastReviewedAt: '2026-12-21T05:00:00.000Z' })]);
    expect((await pc.listUserReviewLogs('local')).map((r) => r.id)).toEqual(['r1']);
    expect((await pc.listAttempts('local'))[0]).toMatchObject({ id: 'a1', cause: 'grammar', correct: false });
  });

  it('비행기 모드: 공부는 기기에 저장되고, 연결되면 올라간다', async () => {
    const server = new FakeServer();
    const [phone, pc] = await Promise.all([device(), device()]);
    server.offline = true;
    await phone.addUserWord(word('w1'));
    await phone.addReadingLog({ id: 'rd1', userId: 'local', passageId: 'p001', startedAt: '2026-12-21T05:00:00.000Z', finishedAt: '2026-12-21T05:03:00.000Z', lookups: 2 });
    await expect(syncOnce(phone, server)).rejects.toThrow();
    expect(await phone.countOutbox()).toBe(2); // 보낼 목록에 그대로
    expect(await phone.listUserWords('local')).toHaveLength(1); // 공부 기록은 기기에 있음

    server.offline = false;
    await syncOnce(phone, server);
    expect(await phone.countOutbox()).toBe(0);
    await syncOnce(pc, server);
    expect(await pc.listReadingLogs('local')).toHaveLength(1);
  });

  it('PC에서 지운 단어는 폰에서도 지워진다 (카드도 함께)', async () => {
    const server = new FakeServer();
    const [phone, pc] = await Promise.all([device(), device()]);
    await phone.addUserWord(word('w1'));
    await phone.addCards([card('w1')]);
    await syncOnce(phone, server);
    await syncOnce(pc, server);

    await pc.deleteUserWord('w1');
    await syncOnce(pc, server);
    await syncOnce(phone, server);
    expect(await phone.listUserWords('local')).toEqual([]);
    expect(await phone.listCards('local')).toEqual([]);
    // 다시 동기화해도 되살아나지 않는다
    await syncOnce(pc, server);
    expect(await pc.listCards('local')).toEqual([]);
  });

  it('같은 카드를 양쪽에서 복습하면 더 최근 것이 남고, 복습 기록은 둘 다 남는다', async () => {
    const server = new FakeServer();
    const [phone, pc] = await Promise.all([device(), device()]);
    await phone.addUserWord(word('w1'));
    await phone.addCards([card('w1')]);
    await syncOnce(phone, server);
    await syncOnce(pc, server);

    await phone.saveReview(card('w1', { reps: 1, due: '2026-12-24T00:00:00.000Z', lastReviewedAt: '2026-12-21T09:00:00.000Z' }), log('r-phone', 'w1.en-ko', '2026-12-21T09:00:00.000Z'));
    await pc.saveReview(card('w1', { reps: 1, due: '2026-12-22T00:00:00.000Z', lastReviewedAt: '2026-12-21T20:00:00.000Z' }), log('r-pc', 'w1.en-ko', '2026-12-21T20:00:00.000Z'));
    await syncOnce(phone, server);
    await syncOnce(pc, server);
    await syncOnce(phone, server);

    expect(server.table('card').get('w1.en-ko')!.last_reviewed_at).toBe('2026-12-21T20:00:00.000Z');
    for (const d of [phone, pc]) {
      expect((await d.listCards('local'))[0]!.lastReviewedAt).toBe('2026-12-21T20:00:00.000Z');
      expect((await d.listUserReviewLogs('local')).map((r) => r.id).sort()).toEqual(['r-pc', 'r-phone']);
    }
  });

  it('설정은 나중에 저장한 쪽', async () => {
    const server = new FakeServer();
    const [phone, pc] = await Promise.all([device(), device()]);
    const s = (score: number, updatedAt: string) => ({ userId: 'local', dailyReviews: 30, dailyPassages: 1, dailyPart5: 10, targetScore: score, updatedAt });
    await phone.saveSettings(s(800, '2026-12-21T01:00:00.000Z'));
    await pc.saveSettings(s(850, '2026-12-21T02:00:00.000Z'));
    await syncOnce(pc, server);
    await syncOnce(phone, server); // 폰 것(더 옛날)을 올려도
    await syncOnce(pc, server);
    // 폰은 받을 때 더 최근 것(850)으로 바꾼 뒤 올리므로, 서버와 두 기기 모두 850
    expect((await pc.getSettings('local'))!.targetScore).toBe(850);
    expect((await phone.getSettings('local'))!.targetScore).toBe(850);
    expect(server.table('settings').get('me')!.target_score).toBe(850);
  });

  it('올리는 동안 또 바뀐 기록은 보낼 목록에 남는다', async () => {
    const server = new FakeServer();
    const phone = await device();
    await phone.addUserWord(word('w1'));
    await phone.addCards([card('w1')]);
    const entries = await phone.listOutbox();
    await phone.saveReview(card('w1', { reps: 1 }), log('r1', 'w1.en-ko', '2026-12-21T05:00:00.000Z')); // 보내는 사이에 복습
    await phone.ackOutbox(entries);
    expect((await phone.listOutbox()).map((e) => e.table + ':' + e.id).sort()).toEqual(['card:w1.en-ko', 'review_log:r1']);
    void server;
  });

  it('동기화 전부터 쓰던 기기(버전 3)는 기존 기록이 전부 보낼 목록에 들어간다', async () => {
    const factory = new IDBFactory();
    await new Promise<void>((resolve) => {
      const open = factory.open('english-study', 1);
      open.onupgradeneeded = () => {
        const db = open.result;
        db.createObjectStore('user_word', { keyPath: 'id' }).createIndex('by_user', 'userId');
        db.createObjectStore('lookup_log', { keyPath: 'id' }).createIndex('by_user_passage', ['userId', 'passageId']);
        open.transaction!.objectStore('user_word').put(word('old'));
      };
      open.onsuccess = () => { open.result.close(); resolve(); };
    });
    const db = await openLocalDb(factory);
    expect(await db.listOutbox()).toEqual([expect.objectContaining({ table: 'user_word', id: 'old', op: 'put' })]);
  });
});
