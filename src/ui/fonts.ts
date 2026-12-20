// 설정한 영어 글씨체를 화면에 적용한다 (D15). 각 화면은 CSS 변수 --font-reading / --font-word / --font-question만 쓴다.
import { FONT_AREAS, fontStack, fontsOf } from '../domain/fonts';
import type { Settings } from '../domain/types';

export function applyFonts(s: Pick<Settings, 'fonts'>, el: HTMLElement = document.documentElement): void {
  const f = fontsOf(s);
  for (const a of FONT_AREAS) el.style.setProperty(`--font-${a.id}`, fontStack(f[a.id]));
}
