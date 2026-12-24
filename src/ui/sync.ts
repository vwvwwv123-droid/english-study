// 동기화 조종 (M5, F10). 로그인했을 때만 돈다. 언제: 앱을 열 때, 인터넷이 다시 연결될 때,
// 앱으로 돌아올 때, 5분마다, 그리고 기록을 저장하고 3초 뒤.
// 로그인 안 했으면 서버 코드를 아예 불러오지 않는다 (인터넷 없이도 앱이 그대로 열리게).
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from '../config';
import type { LocalDb } from '../store/local-db';
import { supabaseRemote } from '../store/remote';
import { syncOnce } from '../store/sync';

const AUTH_KEY = 'english-study-auth';
const LAST_KEY = 'english-study-last-sync';

export type SyncStatus = 'off' | 'idle' | 'running' | 'offline' | 'error';
export interface SyncState {
  status: SyncStatus;
  email?: string;
  /** 마지막으로 성공한 시각 */
  lastAt?: string;
  /** 아직 서버에 못 보낸 기록 수 */
  pending: number;
  error?: string;
}

export interface SyncController {
  state(): SyncState;
  /** 상태가 바뀔 때마다 부른다. 돌려준 함수로 그만 듣기 */
  subscribe(fn: (s: SyncState) => void): () => void;
  /** 실패하면 한국어 오류 문장, 성공하면 null */
  signIn(email: string, password: string): Promise<string | null>;
  signOut(): Promise<void>;
  syncNow(): Promise<void>;
  /** 기록을 저장했다고 알림 → 잠시 뒤 동기화 */
  changed(): void;
}

let clientPromise: Promise<SupabaseClient> | null = null;
function client(): Promise<SupabaseClient> {
  clientPromise ??= import('@supabase/supabase-js').then((m) =>
    m.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY } }));
  return clientPromise;
}

/** 서버·라이브러리 오류를 사용자에게 보여 줄 문장으로 */
export function syncErrorText(message: string): string {
  if (/invalid login credentials/i.test(message)) return '이메일이나 비밀번호가 맞지 않아요';
  if (/email not confirmed/i.test(message)) return '아직 확인되지 않은 계정이에요 (Supabase에서 확인 처리가 필요해요)';
  if (/fetch|network|load failed/i.test(message)) return '인터넷 연결을 확인해 주세요';
  if (/jwt|token|refresh/i.test(message)) return '로그인이 만료됐어요. 로그아웃 후 다시 로그인해 주세요';
  if (/permission denied/i.test(message)) return '서버 권한 설정이 안 됐어요 (002 SQL을 실행했는지 확인)';
  if (/custom_example/i.test(message)) return '서버에 예문 칸이 아직 없어요 (Supabase에서 003 SQL을 실행해 주세요)';
  return message;
}

export function createSync(db: LocalDb, onPulled: () => void): SyncController {
  const listeners = new Set<(s: SyncState) => void>();
  let state: SyncState = { status: 'off', pending: 0, lastAt: localStorage.getItem(LAST_KEY) ?? undefined };
  let running = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const set = (patch: Partial<SyncState>) => {
    state = { ...state, ...patch };
    for (const fn of listeners) fn(state);
  };
  const refreshPending = async () => set({ pending: await db.countOutbox() });

  async function syncNow(): Promise<void> {
    if (state.status === 'off') return refreshPending();
    if (!navigator.onLine) {
      set({ status: 'offline' });
      return refreshPending();
    }
    if (running) {
      again = true; // 도는 중이면 끝나고 한 번 더
      return;
    }
    running = true;
    set({ status: 'running', error: undefined });
    try {
      const { pulled } = await syncOnce(db, supabaseRemote(await client()));
      const lastAt = new Date().toISOString();
      localStorage.setItem(LAST_KEY, lastAt);
      set({ status: 'idle', lastAt });
      if (pulled > 0) onPulled();
    } catch (e) {
      set({ status: navigator.onLine ? 'error' : 'offline', error: syncErrorText(e instanceof Error ? e.message : String(e)) });
    } finally {
      running = false;
      await refreshPending();
    }
    if (again) {
      again = false;
      await syncNow();
    }
  }

  // 시작: 이 기기에 로그인 기록이 있을 때만 서버 코드를 불러온다
  void (async () => {
    await refreshPending();
    if (!localStorage.getItem(AUTH_KEY)) return;
    const { data } = await (await client()).auth.getSession();
    if (!data.session) return;
    set({ status: 'idle', email: data.session.user.email });
    await syncNow();
  })();
  addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  setInterval(() => void syncNow(), 5 * 60_000);

  return {
    state: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async signIn(email, password) {
      if (!email.trim() || !password) return '이메일과 비밀번호를 넣어 주세요';
      try {
        const { data, error } = await (await client()).auth.signInWithPassword({ email: email.trim(), password });
        if (error) return syncErrorText(error.message);
        set({ status: 'idle', email: data.user.email });
      } catch (e) {
        return syncErrorText(e instanceof Error ? e.message : String(e));
      }
      await syncNow();
      return null;
    },
    async signOut() {
      // 기기의 공부 기록은 그대로 둔다. 다시 로그인하면 이어서 맞춘다
      await (await client()).auth.signOut({ scope: 'local' });
      set({ status: 'off', email: undefined, error: undefined });
    },
    syncNow,
    changed() {
      clearTimeout(timer);
      if (state.status === 'off') {
        void refreshPending();
        return;
      }
      timer = setTimeout(() => void syncNow(), 3000);
    },
  };
}

/** 기기 DB를 감싸서, 저장(add·save·delete)이 끝날 때마다 동기화에 알린다 */
export function notifyingDb(db: LocalDb, changed: () => void): LocalDb {
  return new Proxy(db, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver);
      if (typeof v !== 'function') return v;
      if (typeof prop === 'string' && /^(add|save|delete)/.test(prop)) {
        return async (...args: unknown[]) => {
          const r = await (v as (...a: unknown[]) => Promise<unknown>).apply(target, args);
          changed();
          return r;
        };
      }
      return v.bind(target);
    },
  });
}
