// 동기화 한 번 (M5, D17): 다른 기기가 올린 것을 받아 합치고 → 보낼 목록을 서버에 올린다.
// 공부는 늘 기기 DB에 먼저 저장되므로(D1), 인터넷이 없으면 그냥 실패하고 보낼 목록에 남는다.
import { fromRow, SYNC_TABLES, toRow, type Row } from '../domain/sync';
import type { LocalDb } from './local-db';
import type { Remote } from './remote';
import { LOCAL_USER_ID } from './user';

const CHUNK = 500;
/** 받을 때 지난번 시각보다 1분 앞부터 다시 본다 (같은 때 올라온 행을 놓치지 않게. 겹쳐 받아도 합치기는 결과가 같다) */
const OVERLAP_MS = 60_000;

export interface SyncResult {
  pushed: number;
  pulled: number;
}

export async function syncOnce(db: LocalDb, remote: Remote, now: () => Date = () => new Date()): Promise<SyncResult> {
  // 1) 받기 먼저: 다른 기기가 올린 것을 합친다 (더 최근 카드·설정이면 기기 것이 바뀐다)
  let pulled = 0;
  for (const table of SYNC_TABLES) {
    const key = 'pulled:' + table;
    const cursor = (await db.getMeta(key)) as string | undefined;
    const since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
    const rows: Row[] = await remote.pull(table, since);
    if (rows.length === 0) continue;
    pulled += await db.mergeRemote(table, rows.map((r) => fromRow(table, r, LOCAL_USER_ID)));
    const last = rows.map((r) => new Date(r.server_at as string).toISOString()).sort().at(-1)!;
    if (!cursor || last > cursor) await db.setMeta(key, last);
  }

  // 2) 보내기: 보낼 목록의 기록을 "지금 기기에 있는 값"으로 올린다 → 합친 결과(이긴 쪽)가 올라간다
  let pushed = 0;
  const outbox = await db.listOutbox();
  for (const table of SYNC_TABLES) {
    const mine = outbox.filter((e) => e.table === table);
    if (mine.length === 0) continue;
    const puts = mine.filter((e) => e.op === 'put').map((e) => e.id);
    const dels = mine.filter((e) => e.op === 'delete').map((e) => e.id);
    const recs = await db.getRecords(table, puts); // 그사이 지워진 것은 빠진다
    const rows = recs.map((r) => toRow(table, r));
    for (let i = 0; i < rows.length; i += CHUNK) await remote.upsert(table, rows.slice(i, i + CHUNK));
    if (dels.length && table === 'user_word') await remote.markDeleted(table, dels, now().toISOString());
    await db.ackOutbox(mine); // 올린 뒤에만 지운다. 보내는 동안 또 바뀐 줄은 남는다
    pushed += rows.length + dels.length;
  }

  return { pushed, pulled };
}
