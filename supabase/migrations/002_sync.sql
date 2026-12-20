-- 002: 동기화 준비 (M5)
-- 1) 로그인한 사용자(authenticated)에게 표 권한을 준다.
--    이 프로젝트는 새 표에 권한을 자동으로 주지 않아서, 001만으로는 "permission denied for table"이 난다.
--    로그인 안 한 사람(anon)에게는 주지 않는다. 행 단위로는 001의 RLS(본인 것만)가 다시 막는다.
grant usage on schema public to authenticated;
grant select, insert, update on table
  user_word, lookup_log, card, review_log, attempt, reading_log, settings
  to authenticated;

-- 2) server_at: 서버가 이 행을 받은(또는 바꾼) 시각.
--    다른 기기는 "지난번 이후 server_at이 지난 행"만 가져온다.
--    기기 시계가 아니라 서버 시계라서, 비행기 모드에서 오래전에 만든 기록이 늦게 올라와도 빠지지 않는다.
create or replace function public.touch_server_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_at := clock_timestamp();
  return new;
end $$;
revoke execute on function public.touch_server_at() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['user_word', 'lookup_log', 'card', 'review_log', 'attempt', 'reading_log', 'settings'] loop
    execute format('alter table %I add column if not exists server_at timestamptz not null default clock_timestamp()', t);
    execute format('drop trigger if exists touch_server_at on %I', t);
    execute format('create trigger touch_server_at before insert or update on %I for each row execute function public.touch_server_at()', t);
    execute format('create index if not exists %I on %I (user_id, server_at)', t || '_server_at', t);
  end loop;
end $$;
