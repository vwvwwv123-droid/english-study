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
