// 서버(Supabase) 쪽. 동기화(sync.ts)는 이 모양(Remote)만 알고, 테스트에서는 가짜 서버를 넣는다.
import type { SupabaseClient } from '@supabase/supabase-js';
import { APPEND_ONLY, type Row, type SyncTable } from '../domain/sync';

export interface Remote {
  /** 행 올리기. 같은 id가 있으면: 기록(추가만)은 그대로 두고, 나머지는 덮어쓴다 */
  upsert(table: SyncTable, rows: Row[]): Promise<void>;
  /** 단어 지움 표시 (다른 기기에도 전해지도록 행은 남긴다) */
  markDeleted(table: 'user_word', ids: string[], at: string): Promise<void>;
  /** since 이후 서버가 받은 행 (server_at 순서). since가 없으면 전부 */
  pull(table: SyncTable, since: string | null): Promise<Row[]>;
}

const PAGE = 1000;

export function supabaseRemote(client: SupabaseClient): Remote {
  return {
    async upsert(table, rows) {
      const { error } = await client.from(table).upsert(rows, {
        onConflict: table === 'settings' ? 'user_id' : 'id',
        ignoreDuplicates: APPEND_ONLY.has(table),
        defaultToNull: false, // 보내지 않은 열(user_id, deleted_at)은 서버 기본값·기존 값 유지
      });
      if (error) throw new Error(error.message);
    },
    async markDeleted(table, ids, at) {
      const { error } = await client.from(table).update({ deleted_at: at }).in('id', ids);
      if (error) throw new Error(error.message);
    },
    async pull(table, since) {
      const out: Row[] = [];
      for (let from = 0; ; from += PAGE) {
        let q = client.from(table).select('*').order('server_at').order(table === 'settings' ? 'user_id' : 'id').range(from, from + PAGE - 1);
        if (since) q = q.gte('server_at', since);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        out.push(...(data as Row[]));
        if (data.length < PAGE) return out;
      }
    },
  };
}
