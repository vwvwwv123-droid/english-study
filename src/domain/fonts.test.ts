import { describe, expect, it } from 'vitest';
import { DEFAULT_FONTS, FONTS, fontsOf } from './fonts';
import { DEFAULT_DAILY, validateSettings } from './settings';

const base = { userId: 'me', ...DEFAULT_DAILY, updatedAt: '2026-12-21T00:00:00Z' };

describe('영어 글씨체', () => {
  it('5개, 첫 번째는 시험지 글씨', () => {
    expect(FONTS).toHaveLength(5);
    expect(FONTS[0]!.stack.startsWith('Arial')).toBe(true);
  });
  it('설정이 없으면 기본값 (문제는 시험지 글씨)', () => {
    expect(fontsOf({})).toEqual(DEFAULT_FONTS);
    expect(fontsOf({}).question).toBe('exam');
  });
  it('영역마다 따로 정한다', () => {
    expect(fontsOf({ fonts: { word: 'atkinson' } })).toEqual({ ...DEFAULT_FONTS, word: 'atkinson' });
  });
  it('모르는 값은 기본값으로, 검사에서는 잡는다', () => {
    const bad = { ...base, fonts: { reading: 'comic-sans' } } as never;
    expect(fontsOf(bad).reading).toBe(DEFAULT_FONTS.reading);
    expect(validateSettings(bad)).toHaveLength(1);
    expect(validateSettings({ ...base, fonts: { reading: 'literata' } })).toEqual([]);
  });
});
