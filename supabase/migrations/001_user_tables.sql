-- 001: 사용자 테이블 (설계 4장). 기기 DB(IndexedDB)와 같은 이름·같은 열.
-- 콘텐츠(사전·글·문제)는 앱에 들어 있으므로 서버에 두지 않는다.
-- 모든 테이블: user_id = 로그인한 본인(auth.uid()). RLS로 "본인 것만 읽고 쓰기".
-- id는 기기에서 만든 UUID 문자열. 같은 id를 두 번 보내도 덮어쓰기만 된다(upsert).

-- 담은 단어. 지우면 deleted_at만 채운다 (다른 기기에도 "지워짐"이 전해지도록)
create table if not exists user_word (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  sense_id text,
  custom_text text,
  custom_ko text,
  source_passage_id text,
  source_sentence_no int,
  added_at timestamptz not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 글에서 단어를 누른 기록 (추가만, D3)
create table if not exists lookup_log (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  word text not null,
  sense_id text,
  passage_id text not null,
  sentence_no int not null,
  at timestamptz not null
);

-- 복습 카드 (일정 요약. review_log로 다시 계산할 수 있다)
create table if not exists card (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  user_word_id text not null,
  kind text not null check (kind in ('en-ko', 'ko-en', 'listen')),
  stability double precision not null,
  difficulty double precision not null,
  due timestamptz not null,
  reps int not null,
  lapses int not null,
  last_reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 복습 한 번 (추가만, D3)
create table if not exists review_log (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  card_id text not null,
  rating smallint not null check (rating between 1 and 4),
  quiz_type text not null,
  answer_ms int not null,
  reviewed_at timestamptz not null
);

-- 문제 푼 기록 (추가만, D3)
create table if not exists attempt (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  question_id text not null,
  chosen smallint not null,
  correct boolean not null,
  cause text check (cause in ('word', 'grammar', 'reading', 'time')),
  time_ms int not null,
  at timestamptz not null
);

-- 읽은 글 기록
create table if not exists reading_log (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  passage_id text not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  lookups int not null default 0,
  score int
);

-- 설정 (사용자당 하나, 나중에 바꾼 쪽이 이긴다)
create table if not exists settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  target_score int check (target_score between 10 and 990),
  target_date date,
  daily_reviews int not null,
  daily_passages int not null,
  daily_part5 int not null,
  fonts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null
);

-- 본인 것만 (RLS). 공개 키(anon)가 알려져도 남의 행은 못 본다.
do $$
declare t text;
begin
  foreach t in array array['user_word', 'lookup_log', 'card', 'review_log', 'attempt', 'reading_log', 'settings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists own_rows on %I', t);
    execute format(
      'create policy own_rows on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- 다른 기기에서 "이 시각 이후 바뀐 것"을 가져올 때 쓰는 색인
create index if not exists user_word_sync on user_word (user_id, updated_at);
create index if not exists card_sync on card (user_id, updated_at);
create index if not exists lookup_log_user on lookup_log (user_id, at);
create index if not exists review_log_user on review_log (user_id, reviewed_at);
create index if not exists attempt_user on attempt (user_id, at);
create index if not exists reading_log_user on reading_log (user_id, started_at);
