// 기기 DB (IndexedDB). 담기·누른 기록은 여기에 먼저 쓴다 (D1 기기 먼저 저장).
// 서버 동기화(M5)는 이 위에 "보낼 목록"을 더한다.
import type { LookupLog, UserWord } from '../domain/types';

const DB_NAME = 'english-study';
const DB_VERSION = 1;

/** 테이블(저장소) 이름. 설계 4장 사용자 테이블과 같은 이름 */
const USER_WORD = 'user_word';
const LOOKUP_LOG = 'lookup_log';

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

export interface LocalDb {
  addUserWord(w: UserWord): Promise<void>;
  deleteUserWord(id: string): Promise<void>;
  listUserWords(userId: string): Promise<UserWord[]>;
  addLookup(l: LookupLog): Promise<void>;
  countLookups(userId: string, passageId: string): Promise<number>;
  close(): void;
}

/** DB를 연다. 테스트에서는 가짜 IndexedDB(factory)를 넘긴다. */
export async function openLocalDb(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<LocalDb> {
  const open = factory.open(name, DB_VERSION);
  open.onupgradeneeded = () => {
    const db = open.result;
    // 버전 1: 처음 만들 때. 나중에 구조를 바꾸면 버전을 올리고 아래에 단계를 추가한다 (지우지 않는다).
    if (!db.objectStoreNames.contains(USER_WORD)) {
      const s = db.createObjectStore(USER_WORD, { keyPath: 'id' });
      s.createIndex('by_user', 'userId');
    }
    if (!db.objectStoreNames.contains(LOOKUP_LOG)) {
      const s = db.createObjectStore(LOOKUP_LOG, { keyPath: 'id' });
      s.createIndex('by_user_passage', ['userId', 'passageId']);
    }
  };
  const db = await request(open);

  return {
    async addUserWord(w) {
      const tx = db.transaction(USER_WORD, 'readwrite');
      tx.objectStore(USER_WORD).put(w);
      await done(tx);
    },
    async deleteUserWord(id) {
      const tx = db.transaction(USER_WORD, 'readwrite');
      tx.objectStore(USER_WORD).delete(id);
      await done(tx);
    },
    async listUserWords(userId) {
      const tx = db.transaction(USER_WORD, 'readonly');
      return request(tx.objectStore(USER_WORD).index('by_user').getAll(userId) as IDBRequest<UserWord[]>);
    },
    async addLookup(l) {
      const tx = db.transaction(LOOKUP_LOG, 'readwrite');
      tx.objectStore(LOOKUP_LOG).add(l); // 추가만 (D3)
      await done(tx);
    },
    async countLookups(userId, passageId) {
      const tx = db.transaction(LOOKUP_LOG, 'readonly');
      return request(tx.objectStore(LOOKUP_LOG).index('by_user_passage').count([userId, passageId]));
    },
    close: () => db.close(),
  };
}
