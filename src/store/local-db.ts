// 기기 DB (IndexedDB). 담기·누른 기록은 여기에 먼저 쓴다 (D1 기기 먼저 저장).
// 서버 동기화(M5)는 이 위에 "보낼 목록"을 더한다.
import type { Attempt, Card, LookupLog, ReadingLog, ReviewLog, Settings, UserWord } from '../domain/types';

const DB_NAME = 'english-study';
const DB_VERSION = 3;

/** 테이블(저장소) 이름. 설계 4장 사용자 테이블과 같은 이름 */
const USER_WORD = 'user_word';
const LOOKUP_LOG = 'lookup_log';
const CARD = 'card';
const REVIEW_LOG = 'review_log';
const SETTINGS = 'settings';
const ATTEMPT = 'attempt';
const READING_LOG = 'reading_log';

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
  listCards(userId: string): Promise<Card[]>;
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
    const reviewLog = open.transaction!.objectStore(REVIEW_LOG);
    if (!reviewLog.indexNames.contains('by_user')) reviewLog.createIndex('by_user', 'userId');
    if (!db.objectStoreNames.contains(SETTINGS)) db.createObjectStore(SETTINGS, { keyPath: 'userId' });
    if (!db.objectStoreNames.contains(ATTEMPT)) {
      db.createObjectStore(ATTEMPT, { keyPath: 'id' }).createIndex('by_user', 'userId');
    }
    if (!db.objectStoreNames.contains(READING_LOG)) {
      db.createObjectStore(READING_LOG, { keyPath: 'id' }).createIndex('by_user', 'userId');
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
      // 단어를 지우면 그 단어의 카드도 지운다. 복습 기록은 남긴다 (D3 추가만)
      const tx = db.transaction([USER_WORD, CARD], 'readwrite');
      tx.objectStore(USER_WORD).delete(id);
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
      const tx = db.transaction(LOOKUP_LOG, 'readwrite');
      tx.objectStore(LOOKUP_LOG).add(l); // 추가만 (D3)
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
      const tx = db.transaction(CARD, 'readwrite');
      for (const c of cards) tx.objectStore(CARD).add(c);
      await done(tx);
    },
    async saveReview(card, log) {
      const tx = db.transaction([CARD, REVIEW_LOG], 'readwrite');
      tx.objectStore(CARD).put(card);
      tx.objectStore(REVIEW_LOG).add(log); // 추가만 (D3)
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
      const tx = db.transaction(SETTINGS, 'readwrite');
      tx.objectStore(SETTINGS).put(s); // 설정은 한 줄을 덮어쓴다 (기록이 아니라 현재 값)
      await done(tx);
    },
    async addAttempt(a) {
      const tx = db.transaction(ATTEMPT, 'readwrite');
      tx.objectStore(ATTEMPT).add(a); // 추가만 (D3)
      await done(tx);
    },
    async listAttempts(userId) {
      const tx = db.transaction(ATTEMPT, 'readonly');
      return request(tx.objectStore(ATTEMPT).index('by_user').getAll(userId) as IDBRequest<Attempt[]>);
    },
    async addReadingLog(r) {
      const tx = db.transaction(READING_LOG, 'readwrite');
      tx.objectStore(READING_LOG).add(r);
      await done(tx);
    },
    async listReadingLogs(userId) {
      const tx = db.transaction(READING_LOG, 'readonly');
      return request(tx.objectStore(READING_LOG).index('by_user').getAll(userId) as IDBRequest<ReadingLog[]>);
    },
    close: () => db.close(),
  };
}
