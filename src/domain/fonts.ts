// 영어 글씨체 설정 (D15). 화면 영역마다 따로 고른다.
import type { Settings } from './types';

export type FontArea = 'reading' | 'word' | 'question';
export type FontId = 'exam' | 'source-serif' | 'literata' | 'inter' | 'atkinson';

export interface FontOption {
  id: FontId;
  name: string;
  /** 고르는 칸에 쓰는 짧은 이름 */
  short: string;
  note: string;
  /** CSS font-family. 앱에 들어 있는 글꼴을 마지막 대안으로 둔다 (오프라인에서도 같은 모양) */
  stack: string;
}

export const FONTS: FontOption[] = [
  { id: 'exam', name: '시험지 글씨 (Arial)', short: '시험지', note: '토익 공식 샘플 문제지의 문제·보기 글씨. Arial이 없는 기기는 같은 폭의 Arimo로', stack: "Arial, Arimo, 'Helvetica Neue', Helvetica, sans-serif" },
  { id: 'source-serif', name: 'Source Serif', short: 'Source', note: '긴 글을 읽기 편한 책 글씨 (기본 읽기 글씨)', stack: "'Source Serif 4', Georgia, serif" },
  { id: 'literata', name: 'Literata', short: 'Literata', note: '전자책용 글씨. 작은 화면에서도 또렷함', stack: "Literata, Georgia, serif" },
  { id: 'inter', name: 'Inter', short: 'Inter', note: '화면용 깔끔한 글씨', stack: "Inter, Arimo, sans-serif" },
  { id: 'atkinson', name: 'Atkinson Hyperlegible', short: 'Atkinson', note: 'l · I · 1, O · 0처럼 헷갈리는 글자를 잘 구분', stack: "'Atkinson Hyperlegible', Arimo, sans-serif" },
];

export const FONT_AREAS: { id: FontArea; label: string; where: string }[] = [
  { id: 'reading', label: '글 읽기', where: '읽기 화면의 제목과 지문' },
  { id: 'word', label: '단어', where: '단어 뜻 창, 복습 문제의 단어, 단어장, 단어 가족' },
  { id: 'question', label: '문제', where: 'Part 5 문제와 보기, 복습 예문·빈칸, 오답 노트' },
];

/** 기본값: 읽기·단어는 읽기 편한 글씨, 문제는 실제 시험과 같은 글씨 */
export const DEFAULT_FONTS: Record<FontArea, FontId> = { reading: 'source-serif', word: 'source-serif', question: 'exam' };

export function isFontId(x: unknown): x is FontId {
  return FONTS.some((f) => f.id === x);
}

/** 설정에 저장된 글씨체 (없거나 모르는 값이면 기본값) */
export function fontsOf(s: Pick<Settings, 'fonts'>): Record<FontArea, FontId> {
  const out = { ...DEFAULT_FONTS };
  for (const a of FONT_AREAS) {
    const v = s.fonts?.[a.id];
    if (isFontId(v)) out[a.id] = v;
  }
  return out;
}

export function fontStack(id: FontId): string {
  return FONTS.find((f) => f.id === id)!.stack;
}
