// 기기 DB (IndexedDB). 공부 기록은 여기에 먼저 쓴다 (D1 기기 먼저 저장).
// 쓸 때마다 같은 저장 단위(트랜잭션) 안에서 "보낼 목록(outbox)"에도 한 줄 적는다 → 동기화(M5, D17)가 서버로 올린다.
import { remoteCardWins, remoteSettingsWin, SYNC_TABLES, type OutboxEntry, type SyncTable } from '../domain/sync';
import type { Attempt, Card, LookupLog, ReadingLog, ReviewLog, ScanRecord, Settings, UserWord } from '../domain/types';

const DB_NAME = 'english-study';
const DB_VERSION = 5;

/** 테이블(저장소) 이름. 설계 4장 사용자 테이블과 같은 이름 */
const USER_WORD = 'user_word';
const LOOKUP_LOG = 'lookup_log';
const CARD = 'card';
const REVIEW_LOG = 'review_log';
const SETTINGS = 'settings';
const ATTEMPT = 'attempt';
const READING_LOG = 'reading_log';
/** 버전 4 (M5): 보낼 목록, 동기화 메모(마지막으로 받은 시각 등) */
const OUTBOX = 'outbox';
const META = 'meta';
/** 버전 5 (D21): 사진에서 읽은 기록. 이 기기에만 두고 서버로 보내지 않는다 */
const SCAN = 'scan';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    // 요청 하나가 실패하면 tx.error가 아직 비어 있을 수 있어서, 비면 직접 오류를 만든다
    tx.onerror = () => reject(tx.error ?? new Error('기기 DB 저장 실패'));
    tx.onabort = () => reject(tx.error ?? new Error('기기 DB 저장 취소'));
  });
}

/** 보낼 목록 한 줄의 rev. 같은 줄이 다시 쓰이면 값이 바뀐다 */
const newRev = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/** 같은 트랜잭션 안에서 "이 기록을 보내야 함"을 적는다 */
function enqueue(tx: IDBTransaction, table: SyncTable, id: string, op: OutboxEntry['op'] = 'put'): void {
  tx.objectStore(OUTBOX).put({ table, id, op, rev: newRev() } satisfies OutboxEntry);
}

export interface LocalDb {
  addUserWord(w: UserWord): Promise<void>;
  deleteUserWord(id: string): Promise<void>;
  listUserWords(userId: string): Promise<UserWord[]>;
  addLookup(l: LookupLog): Promise<void>;
  countLookups(userId: string, passageId: string): Promise<number>;
  listCards(userId: string): Promise<Card[]>;
  /** 없는 카드만 추가 (이미 있는 id는 건너뜀) */
  addCards(cards: Card[]): Promise<void>;
  /** 카드 갱신과 복습 기록 추가를 한 번에 (둘 중 하나만 저장되는 일이 없게) */
  saveReview(card: Card, log: ReviewLog): Promise<void>;
  listReviewLogs(cardId: string): Promise<ReviewLog[]>;
  /** 내 복습 기록 전체 (오늘 몇 개 했나 세기용) */
  listUserReviewLogs(userId: string): Promise<ReviewLog[]>;
  /** 저장한 적 없으면 undefined */
  getSettings(userId: string): Promise<Settings | undefined>;
  saveSettings(s: Settings): Promise<void>;
  addAttempt(a: Attempt): Promise<void>;
  listAttempts(userId: string): Promise<Attempt[]>;
  addReadingLog(r: ReadingLog): Promise<void>;
  listReadingLogs(userId: string): Promise<ReadingLog[]>;

  /** 사진에서 읽은 기록 (이 기기에만). 단어와 함께 한 번에 저장한다 */
  addScan(scan: ScanRecord, words: UserWord[]): Promise<void>;
  listScans(userId: string): Promise<ScanRecord[]>;
  deleteScan(id: string): Promise<void>;

  // ===== 동기화용 (M5) =====
  listOutbox(): Promise<OutboxEntry[]>;
  countOutbox(): Promise<number>;
  /** 보낸 줄 지우기. 보내는 동안 다시 쓰인 줄(rev가 바뀐 줄)은 남긴다 */
  ackOutbox(entries: OutboxEntry[]): Promise<void>;
  /** id 목록의 기록 (없는 것은 빠짐) */
  getRecords(table: SyncTable, ids: string[]): Promise<object[]>;
  /** 서버에서 받은 기록 합치기 (보낼 목록에는 안 적음). 실제로 바뀐 수를 돌려준다 */
  mergeRemote(table: SyncTable, recs: Record<string, unknown>[]): Promise<number>;
  getMeta(key: string): Promise<unknown>;
  setMeta(key: string, value: unknown): Promise<void>;
  close(): void;
}

/** DB를 연다. 테스트에서는 가짜 IndexedDB(factory)를 넘긴다. */
export async function openLocalDb(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<LocalDb> {
  const open = factory.open(name, DB_VERSION);
  open.onupgradeneeded = (ev) => {
    const db = open.result;
    const tx = open.transaction!;
    // 버전 1: 처음 만들 때. 나중에 구조를 바꾸면 버전을 올리고 아래에 단계를 추가한다 (지우지 않는다).
    if (!db.objectStoreNames.contains(USER_WORD)) {
      const s = db.createObjectStore(USER_WORD, { keyPath: 'id' });
      s.createIndex('by_user', 'userId');
    }
    if (!db.objectStoreNames.contains(LOOKUP_LOG)) {
      const s = db.createObjectStore(LOOKUP_LOG, { keyPath: 'id' });
      s.createIndex('by_user_passage', ['userId', 'passageId']);
    }
    // 버전 2 (M3 복습): 카드, 복습 기록
    if (!db.objectStoreNames.contains(CARD)) {
      const s = db.createObjectStore(CARD, { keyPath: 'id' });
      s.createIndex('by_user', 'userId');
      s.createIndex('by_user_word', 'userWordId');
    }
    if (!db.objectStoreNames.contains(REVIEW_LOG)) {
      const s = db.createObjectStore(REVIEW_LOG, { keyPath: 'id' });
      s.createIndex('by_card', 'cardId');
    }
    // 버전 3 (M4): 복습 기록을 사용자별로 찾는 색인, 설정, 문제 푼 기록, 읽은 기록
    const reviewLog = tx.objectStore(REVIEW_LOG);
    if (!reviewLog.indexNames.contains('by_user')) reviewLog.createIndex('by_user', 'userId');
    if (!db.objectStoreNames.contains(SETTINGS)) db.createObjectStore(SETTINGS, { keyPath: 'userId' });
    if (!db.objectStoreNames.contains(ATTEMPT)) {
      db.createObjectStore(ATTEMPT, { keyPath: 'id' }).createIndex('by_user', 'userId');
    }
    if (!db.objectStoreNames.contains(READING_LOG)) {
      db.createObjectStore(READING_LOG, { keyPath: 'id' }).createIndex('by_user', 'userId');
    }
    // 버전 4 (M5 동기화): 보낼 목록, 동기화 메모.
    // 이미 쓰던 기기라면 지금까지의 기록을 전부 보낼 목록에 넣는다 (첫 동기화 때 한 번에 올라감)
    if (!db.objectStoreNames.contains(OUTBOX)) {
      const outbox = db.createObjectStore(OUTBOX, { keyPath: ['table', 'id'] });
      if (ev.oldVersion > 0) {
        for (const table of SYNC_TABLES) {
          const cur = tx.objectStore(table).openCursor();
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c) return;
            outbox.put({ table, id: String(c.primaryKey), op: 'put', rev: newRev() } satisfies OutboxEntry);
            c.continue();
          };
        }
      }
    }
    if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
    if (!db.objectStoreNames.contains(SCAN)) db.createObjectStore(SCAN, { keyPath: 'id' }).createIndex('by_user', 'userId');
  };
  const db = await request(open);

  return {
    async addUserWord(w) {
      const tx = db.transaction([USER_WORD, OUTBOX], 'readwrite');
      tx.objectStore(USER_WORD).put(w);
      enqueue(tx, 'user_word', w.id);
      await done(tx);
    },
    async deleteUserWord(id) {
      // 단어를 지우면 그 단어의 카드도 지운다. 복습 기록은 남긴다 (D3 추가만).
      // 서버에는 "지움 표시"를 보낸다 → 다른 기기도 지운다
      const tx = db.transaction([USER_WORD, CARD, OUTBOX], 'readwrite');
      tx.objectStore(USER_WORD).delete(id);
      enqueue(tx, 'user_word', id, 'delete');
      const cards = tx.objectStore(CARD);
      const keys = await request(cards.index('by_user_word').getAllKeys(id));
      for (const k of keys) cards.delete(k);
      await done(tx);
    },
    async listUserWords(userId) {
      const tx = db.transaction(USER_WORD, 'readonly');
      return request(tx.objectStore(USER_WORD).index('by_user').getAll(userId) as IDBRequest<UserWord[]>);
    },
    async addLookup(l) {
      const tx = db.transaction([LOOKUP_LOG, OUTBOX], 'readwrite');
      tx.objectStore(LOOKUP_LOG).add(l); // 추가만 (D3)
      enqueue(tx, 'lookup_log', l.id);
      await done(tx);
    },
    async countLookups(userId, passageId) {
      const tx = db.transaction(LOOKUP_LOG, 'readonly');
      return request(tx.objectStore(LOOKUP_LOG).index('by_user_passage').count([userId, passageId]));
    },
    async listCards(userId) {
      const tx = db.transaction(CARD, 'readonly');
      return request(tx.objectStore(CARD).index('by_user').getAll(userId) as IDBRequest<Card[]>);
    },
    async addCards(cards) {
      if (cards.length === 0) return;
      const tx = db.transaction([CARD, OUTBOX], 'readwrite');
      const store = tx.objectStore(CARD);
      for (const c of cards) {
        if (await request(store.getKey(c.id))) continue; // 다른 화면이 먼저 만들었으면 그대로
        store.add(c);
        enqueue(tx, 'card', c.id);
      }
      await done(tx);
    },
    async saveReview(card, log) {
      const tx = db.transaction([CARD, REVIEW_LOG, OUTBOX], 'readwrite');
      tx.objectStore(CARD).put(card);
      tx.objectStore(REVIEW_LOG).add(log); // 추가만 (D3)
      enqueue(tx, 'card', card.id);
      enqueue(tx, 'review_log', log.id);
      await done(tx);
    },
    async listReviewLogs(cardId) {
      const tx = db.transaction(REVIEW_LOG, 'readonly');
      return request(tx.objectStore(REVIEW_LOG).index('by_card').getAll(cardId) as IDBRequest<ReviewLog[]>);
    },
    async listUserReviewLogs(userId) {
      const tx = db.transaction(REVIEW_LOG, 'readonly');
      return request(tx.objectStore(REVIEW_LOG).index('by_user').getAll(userId) as IDBRequest<ReviewLog[]>);
    },
    async getSettings(userId) {
      const tx = db.transaction(SETTINGS, 'readonly');
      return request(tx.objectStore(SETTINGS).get(userId) as IDBRequest<Settings | undefined>);
    },
    async saveSettings(s) {
      const tx = db.transaction([SETTINGS, OUTBOX], 'readwrite');
      tx.objectStore(SETTINGS).put(s); // 설정은 한 줄을 덮어쓴다 (기록이 아니라 현재 값)
      enqueue(tx, 'settings', s.userId);
      await done(tx);
    },
    async addAttempt(a) {
      const tx = db.transaction([ATTEMPT, OUTBOX], 'readwrite');
      tx.objectStore(ATTEMPT).add(a); // 추가만 (D3)
      enqueue(tx, 'attempt', a.id);
      await done(tx);
    },
    async listAttempts(userId) {
      const tx = db.transaction(ATTEMPT, 'readonly');
      return request(tx.objectStore(ATTEMPT).index('by_user').getAll(userId) as IDBRequest<Attempt[]>);
    },
    async addReadingLog(r) {
      const tx = db.transaction([READING_LOG, OUTBOX], 'readwrite');
      tx.objectStore(READING_LOG).add(r);
      enqueue(tx, 'reading_log', r.id);
      await done(tx);
    },
    async listReadingLogs(userId) {
      const tx = db.transaction(READING_LOG, 'readonly');
      return request(tx.objectStore(READING_LOG).index('by_user').getAll(userId) as IDBRequest<ReadingLog[]>);
    },

    async addScan(scan, words) {
      const tx = db.transaction([SCAN, USER_WORD, OUTBOX], 'readwrite');
      tx.objectStore(SCAN).put(scan);
      for (const w of words) {
        tx.objectStore(USER_WORD).put(w);
        enqueue(tx, 'user_word', w.id);
      }
      await done(tx);
    },
    async listScans(userId) {
      const tx = db.transaction(SCAN, 'readonly');
      return request(tx.objectStore(SCAN).index('by_user').getAll(userId) as IDBRequest<ScanRecord[]>);
    },
    async deleteScan(id) {
      const tx = db.transaction(SCAN, 'readwrite');
      tx.objectStore(SCAN).delete(id);
      await done(tx);
    },

    async listOutbox() {
      const tx = db.transaction(OUTBOX, 'readonly');
      return request(tx.objectStore(OUTBOX).getAll() as IDBRequest<OutboxEntry[]>);
    },
    async countOutbox() {
      const tx = db.transaction(OUTBOX, 'readonly');
      return request(tx.objectStore(OUTBOX).count());
    },
    async ackOutbox(entries) {
      if (entries.length === 0) return;
      const tx = db.transaction(OUTBOX, 'readwrite');
      const store = tx.objectStore(OUTBOX);
      for (const e of entries) {
        const now = (await request(store.get([e.table, e.id]))) as OutboxEntry | undefined;
        if (now && now.rev === e.rev) store.delete([e.table, e.id]);
      }
      await done(tx);
    },
    async getRecords(table, ids) {
      const tx = db.transaction(table, 'readonly');
      const store = tx.objectStore(table);
      const found = await Promise.all(ids.map((id) => request(store.get(id) as IDBRequest<object | undefined>)));
      return found.filter((r): r is object => r !== undefined);
    },
    async mergeRemote(table, recs) {
      if (recs.length === 0) return 0;
      const stores = table === 'user_word' || table === 'card' ? [USER_WORD, CARD] : [table];
      const tx = db.transaction(stores, 'readwrite');
      let changed = 0;
      if (table === 'user_word') {
        const words = tx.objectStore(USER_WORD);
        const cards = tx.objectStore(CARD);
        for (const rec of recs) {
          const id = rec.id as string;
          const exists = await request(words.getKey(id));
          if (rec.deletedAt) {
            // 다른 기기에서 지운 단어: 이 기기에서도 단어와 카드를 지운다
            if (!exists) continue;
            words.delete(id);
            for (const k of await request(cards.index('by_user_word').getAllKeys(id))) cards.delete(k);
            changed++;
          } else if (!exists) {
            words.put(rec);
            changed++;
          }
        }
      } else if (table === 'card') {
        const words = tx.objectStore(USER_WORD);
        const cards = tx.objectStore(CARD);
        for (const rec of recs) {
          const remote = rec as unknown as Card;
          if (!(await request(words.getKey(remote.userWordId)))) continue; // 지운 단어의 카드는 받지 않는다
          // 같은 단어·같은 종류의 카드가 이미 있으면(다른 id 포함) 둘 중 하나만 남긴다
          const same = ((await request(cards.index('by_user_word').getAll(remote.userWordId))) as Card[]).filter((c) => c.kind === remote.kind);
          const local = same.find((c) => c.id === remote.id) ?? same[0];
          if (!remoteCardWins(local, remote)) continue;
          for (const c of same) if (c.id !== remote.id) cards.delete(c.id);
          cards.put(remote);
          changed++;
        }
      } else if (table === 'settings') {
        const store = tx.objectStore(SETTINGS);
        for (const rec of recs) {
          const remote = rec as unknown as Settings;
          const local = (await request(store.get(remote.userId))) as Settings | undefined;
          if (!remoteSettingsWin(local, remote)) continue;
          store.put(remote);
          changed++;
        }
      } else {
        // 기록(추가만): 없는 것만 넣는다
        const store = tx.objectStore(table);
        for (const rec of recs) {
          if (await request(store.getKey(rec.id as string))) continue;
          store.put(rec);
          changed++;
        }
      }
      await done(tx);
      return changed;
    },
    async getMeta(key) {
      const tx = db.transaction(META, 'readonly');
      const row = (await request(tx.objectStore(META).get(key))) as { value: unknown } | undefined;
      return row?.value;
    },
    async setMeta(key, value) {
      const tx = db.transaction(META, 'readwrite');
      tx.objectStore(META).put({ key, value });
      await done(tx);
    },
    close: () => db.close(),
  };
}
