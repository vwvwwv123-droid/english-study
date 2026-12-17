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
