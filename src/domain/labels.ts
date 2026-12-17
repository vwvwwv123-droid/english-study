import type { Genre, Pos } from './types';

export const GENRE_LABEL: Record<Genre, string> = {
  email: '이메일',
  notice: '공지',
  ad: '광고',
  article: '기사',
  chat: '문자 대화',
};

export const POS_LABEL: Record<Pos, string> = {
  n: '명사',
  v: '동사',
  adj: '형용사',
  adv: '부사',
  prep: '전치사',
  conj: '접속사',
  pron: '대명사',
  det: '한정사',
};
