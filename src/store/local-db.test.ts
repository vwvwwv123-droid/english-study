import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { openLocalDb } from './local-db';

const word = (id: string, userId = 'local') => ({ id, userId, senseId: 'order.n.1', addedAt: '2026-12-18T00:00:00Z' });

describe('기기 DB', () => {
  it('단어를 담고, 목록을 보고, 지운다', async () => {
    const db = await openLocalDb(new IDBFactory());
    await db.addUserWord(word('a'));
    await db.addUserWord(word('b'));
    await db.addUserWord(word('c', 'someone-else'));
    expect((await db.listUserWords('local')).map((w) => w.id).sort()).toEqual(['a', 'b']);
    await db.deleteUserWord('a');
    expect((await db.listUserWords('local')).map((w) => w.id)).toEqual(['b']);
  });
  it('누른 기록은 글별로 센다, 같은 id는 두 번 못 들어간다', async () => {
    const db = await openLocalDb(new IDBFactory());
    const log = (id: string, passageId: string) => ({ id, userId: 'local', word: 'x', passageId, sentenceNo: 1, at: '' });
    await db.addLookup(log('1', 'p001'));
    await db.addLookup(log('2', 'p001'));
    await db.addLookup(log('3', 'p002'));
    expect(await db.countLookups('local', 'p001')).toBe(2);
    await expect(db.addLookup(log('1', 'p001'))).rejects.toBeInstanceOf(Error);
  });
  it('닫았다 다시 열어도 남아 있다', async () => {
    const f = new IDBFactory();
    const db1 = await openLocalDb(f);
    await db1.addUserWord(word('keep'));
    db1.close();
    const db2 = await openLocalDb(f);
    expect((await db2.listUserWords('local')).map((w) => w.id)).toEqual(['keep']);
  });
});

describe('기기 DB 버전 2 (복습)', () => {
  const card = (id: string, userWordId: string) => ({ id, userId: 'local', userWordId, kind: 'en-ko' as const, stability: 0, difficulty: 0, due: '2026-12-20T00:00:00Z', reps: 0, lapses: 0 });
  const log = (id: string, cardId: string) => ({ id, userId: 'local', cardId, rating: 3 as const, quizType: 'meaning', answerMs: 900, reviewedAt: '2026-12-20T05:00:00Z' });

  it('버전 1에서 올려도 담은 단어가 남아 있다', async () => {
    const f = new IDBFactory();
    // M2 때 만들어진 버전 1 DB를 흉내 낸다
    await new Promise<void>((resolve, reject) => {
      const open = f.open('english-study', 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('user_word', { keyPath: 'id' }).createIndex('by_user', 'userId');
        open.result.createObjectStore('lookup_log', { keyPath: 'id' }).createIndex('by_user_passage', ['userId', 'passageId']);
        open.transaction!.objectStore('user_word').put(word('old'));
      };
      open.onsuccess = () => { open.result.close(); resolve(); };
      open.onerror = () => reject(open.error);
    });
    const db = await openLocalDb(f);
    expect((await db.listUserWords('local')).map((w) => w.id)).toEqual(['old']);
    expect(await db.listCards('local')).toEqual([]);
  });

  it('복습 저장: 카드는 바뀌고 기록은 쌓인다', async () => {
    const db = await openLocalDb(new IDBFactory());
    await db.addCards([card('c1', 'a')]);
    await db.saveReview({ ...card('c1', 'a'), reps: 1 }, log('r1', 'c1'));
    await db.saveReview({ ...card('c1', 'a'), reps: 2 }, log('r2', 'c1'));
    expect((await db.listCards('local'))[0]?.reps).toBe(2);
    expect((await db.listReviewLogs('c1')).map((l) => l.id).sort()).toEqual(['r1', 'r2']);
  });

  it('기록 id가 겹치면 카드도 바뀌지 않는다 (한 번에 저장)', async () => {
    const db = await openLocalDb(new IDBFactory());
    await db.addCards([card('c1', 'a')]);
    await db.saveReview({ ...card('c1', 'a'), reps: 1 }, log('r1', 'c1'));
    await expect(db.saveReview({ ...card('c1', 'a'), reps: 9 }, log('r1', 'c1'))).rejects.toBeInstanceOf(Error);
    expect((await db.listCards('local'))[0]?.reps).toBe(1);
  });

  it('단어를 지우면 카드도 지워지고, 복습 기록은 남는다', async () => {
    const db = await openLocalDb(new IDBFactory());
    await db.addUserWord(word('a'));
    await db.addCards([card('c1', 'a'), card('c2', 'b')]);
    await db.saveReview(card('c1', 'a'), log('r1', 'c1'));
    await db.deleteUserWord('a');
    expect((await db.listCards('local')).map((c) => c.id)).toEqual(['c2']);
    expect(await db.listReviewLogs('c1')).toHaveLength(1);
  });
});

describe('기기 DB 버전 3 (Part 5·오늘 할 일)', () => {
  it('버전 2에서 올려도 카드와 복습 기록이 남고, 예전 기록도 사용자별로 찾힌다', async () => {
    const f = new IDBFactory();
    // M3 때 만들어진 버전 2 DB를 흉내 낸다
    await new Promise<void>((resolve, reject) => {
      const open = f.open('english-study', 2);
      open.onupgradeneeded = () => {
        const db = open.result;
        db.createObjectStore('user_word', { keyPath: 'id' }).createIndex('by_user', 'userId');
        db.createObjectStore('lookup_log', { keyPath: 'id' }).createIndex('by_user_passage', ['userId', 'passageId']);
        const c = db.createObjectStore('card', { keyPath: 'id' });
        c.createIndex('by_user', 'userId');
        c.createIndex('by_user_word', 'userWordId');
        db.createObjectStore('review_log', { keyPath: 'id' }).createIndex('by_card', 'cardId');
        const tx = open.transaction!;
        tx.objectStore('user_word').put(word('old'));
        tx.objectStore('card').put({ id: 'c1', userId: 'local', userWordId: 'old', kind: 'en-ko', stability: 1, difficulty: 5, due: '2026-12-21T00:00:00Z', reps: 1, lapses: 0 });
        tx.objectStore('review_log').put({ id: 'r1', userId: 'local', cardId: 'c1', rating: 3, quizType: 'meaning', answerMs: 900, reviewedAt: '2026-12-20T05:00:00Z' });
      };
      open.onsuccess = () => { open.result.close(); resolve(); };
      open.onerror = () => reject(open.error);
    });
    const db = await openLocalDb(f);
    expect((await db.listUserWords('local')).map((w) => w.id)).toEqual(['old']);
    expect((await db.listCards('local')).map((c) => c.id)).toEqual(['c1']);
    expect((await db.listUserReviewLogs('local')).map((l) => l.id)).toEqual(['r1']);
    expect(await db.getSettings('local')).toBeUndefined();
    expect(await db.listAttempts('local')).toEqual([]);
  });

  it('설정은 한 줄을 덮어쓴다', async () => {
    const db = await openLocalDb(new IDBFactory());
    const s = { userId: 'local', dailyReviews: 50, dailyPassages: 1, dailyPart5: 10, updatedAt: '2026-12-21T00:00:00Z' };
    await db.saveSettings(s);
    await db.saveSettings({ ...s, targetScore: 800, updatedAt: '2026-12-21T01:00:00Z' });
    expect(await db.getSettings('local')).toMatchObject({ targetScore: 800 });
  });

  it('문제 푼 기록과 읽은 기록은 쌓이고, 같은 id는 두 번 못 들어간다', async () => {
    const db = await openLocalDb(new IDBFactory());
    const a = (id: string) => ({ id, userId: 'local', questionId: 'q5.001', chosen: 0, correct: false, cause: 'word' as const, timeMs: 3000, at: '2026-12-21T00:00:00Z' });
    await db.addAttempt(a('a1'));
    await db.addAttempt(a('a2'));
    await expect(db.addAttempt(a('a1'))).rejects.toBeInstanceOf(Error);
    expect(await db.listAttempts('local')).toHaveLength(2);
    await db.addReadingLog({ id: 'g1', userId: 'local', passageId: 'p001', startedAt: '2026-12-21T00:00:00Z', finishedAt: '2026-12-21T00:05:00Z', lookups: 2 });
    expect((await db.listReadingLogs('local'))[0]?.passageId).toBe('p001');
  });
});

describe('사진에서 읽은 기록', () => {
  it('단어와 함께 저장되고, 단어만 보낼 목록에 들어간다. 기록을 지워도 단어는 남는다', async () => {
    const db = await openLocalDb(new IDBFactory());
    await db.addScan({ id: 's', userId: 'local', at: '2026-12-24T00:00:00Z', rawLines: ['abandon'], edits: [], added: 1 },
      [{ id: 'w', userId: 'local', customText: 'abandon', customKo: '버리다', addedAt: '2026-12-24T00:00:00Z' }]);
    expect((await db.listOutbox()).map((o) => o.table)).toEqual(['user_word']);
    await db.deleteScan('s');
    expect(await db.listScans('local')).toEqual([]);
    expect(await db.listUserWords('local')).toHaveLength(1);
  });
});
