// 화면 전환 (주소 # 뒤로 구분). 화면은 공부 규칙(domain)과 저장(store)을 부르기만 한다.
import { defaultSettings } from '../domain/settings';
import { openLocalDb, type LocalDb } from '../store/local-db';
import { LOCAL_USER_ID, nowIso } from '../store/user';
import { h, icon, type IconName } from './dom';
import { applyFonts } from './fonts';
import { renderGrammar } from './grammar';
import { renderHome } from './home';
import { renderPart5 } from './part5';
import { renderReadList } from './readlist';
import { renderReader } from './reader';
import { renderReview } from './review';
import { renderScan } from './scan';
import { renderSettings } from './settings';
import { goNextStep, renderToday } from './today';
import { renderWords } from './words';
import { renderWrong } from './wrong';
import { createSync, notifyingDb, type SyncController } from './sync';

export interface AppContext {
  db: LocalDb;
  go: (hash: string) => void;
  /** 주소 ? 뒤의 값 (예: #/part5?today=1 → today=1). 화면을 열 때마다 바뀐다 */
  query: URLSearchParams;
  sync: SyncController;
}

/** 아래 탭 (홈 · 읽기 · 단어장 · 기록). 이 네 화면에서만 보인다 */
const TABS: [string, string, IconName][] = [['/', '홈', 'home'], ['/read', '읽기', 'book'], ['/words', '단어장', 'cards'], ['/wrong', '기록', 'chart']];

function tabbar(current: string): HTMLElement {
  return h('nav', { class: 'tabbar', 'aria-label': '하단 메뉴' },
    ...TABS.map(([path, label, ic]) =>
      h('a', { href: '#' + path, class: path === current ? 'on' : '', ...(path === current ? { 'aria-current': 'page' } : {}) }, icon(ic, 24), h('span', {}, label))));
}

export async function startApp(root: HTMLElement): Promise<void> {
  let raw: LocalDb;
  try {
    raw = await openLocalDb();
  } catch {
    root.textContent = '이 브라우저에서는 기기 저장소(IndexedDB)를 쓸 수 없습니다. 시크릿 모드라면 일반 창에서 열어 주세요.';
    return;
  }
  const fonts = async () => applyFonts((await raw.getSettings(LOCAL_USER_ID)) ?? defaultSettings(LOCAL_USER_ID, nowIso()));
  await fonts();
  // 다른 기기 기록을 받았으면: 글씨체 다시 적용, 보기만 하는 화면이면 새로 그림 (푸는 중인 화면은 건드리지 않음)
  const sync = createSync(raw, () => {
    void fonts();
    const hash = location.hash.replace(/^#/, '').split('?')[0] || '/';
    if (['/', '/read', '/words', '/wrong'].includes(hash)) void route();
  });
  const db = notifyingDb(raw, () => sync.changed());
  const ctx: AppContext = { db, go: (hash) => (location.hash = hash), query: new URLSearchParams(), sync };

  const route = async () => {
    const [hash = '/', query = ''] = (location.hash.replace(/^#/, '') || '/').split('?');
    ctx.query = new URLSearchParams(query);
    root.replaceChildren();
    document.querySelector('.tabbar')?.remove();
    window.scrollTo(0, 0);
    try {
      const m = hash.match(/^\/p\/([\w-]+)$/);
      if (m) await renderReader(root, ctx, m[1]!);
      else if (hash === '/read') await renderReadList(root, ctx);
      else if (hash === '/words') await renderWords(root, ctx);
      else if (hash === '/scan') await renderScan(root, ctx);
      else if (hash === '/review') await renderReview(root, ctx);
      else if (hash === '/today') await renderToday(root, ctx);
      else if (hash === '/today/next') await goNextStep(ctx);
      else if (hash === '/part5') await renderPart5(root, ctx);
      else if (hash === '/grammar') await renderGrammar(root, ctx);
      else if (hash === '/wrong') await renderWrong(root, ctx);
      else if (hash === '/settings') await renderSettings(root, ctx);
      else await renderHome(root, ctx);
      const tab = TABS.find(([p]) => p === hash || (hash === '' && p === '/'));
      if (tab) document.body.append(tabbar(tab[0]));
    } catch (e) {
      root.textContent = '화면을 여는 중 문제가 생겼습니다: ' + (e instanceof Error ? e.message : String(e));
    }
  };
  window.addEventListener('hashchange', () => void route());
  await route();
}
