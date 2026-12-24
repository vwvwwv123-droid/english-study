-- 003: 사진으로 담은 단어의 예문과 해석 (설계 D21)
alter table user_word add column if not exists custom_example text;
alter table user_word add column if not exists custom_example_ko text;
