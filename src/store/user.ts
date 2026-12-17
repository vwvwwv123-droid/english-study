// 지금은 혼자, 로그인 없이 쓴다 (D7). 모든 사용자 데이터에 이 값을 넣어 두고,
// 동기화(M5)에서 로그인하면 Supabase 계정 id로 바꿔 올린다.
export const LOCAL_USER_ID = 'local';

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
