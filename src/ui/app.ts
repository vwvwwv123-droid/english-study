// 화면 전환 (주소 # 뒤로 구분). 화면은 공부 규칙(domain)과 저장(store)을 부르기만 한다.
import { openLocalDb, type LocalDb } from '../store/local-db';
import { renderHome } from './home';
import { renderPart5 } from './part5';
import { renderSettings } from './settings';
import { goNextStep, renderToday } from './today';
import { renderWrong } from './wrong';
import { renderReader } from './reader';
import { renderReview } from './review';
import { renderWords } from './words';

export interface AppContext {
  db: LocalDb;
  go: (hash: string) => void;
  /** 주소 ? 뒤의 값 (예: #/part5?today=1 → today=1). 화면을 열 때마다 바뀐다 */
  query: URLSearchParams;
}

export async function startApp(root: HTMLElement): Promise<void> {
  let db: LocalDb;
  try {
    db = await openLocalDb();
  } catch {
    root.textContent = '이 브라우저에서는 기기 저장소(IndexedDB)를 쓸 수 없습니다. 시크릿 모드라면 일반 창에서 열어 주세요.';
    return;
  }
  const ctx: AppContext = { db, go: (hash) => (location.hash = hash), query: new URLSearchParams() };

  const route = async () => {
    const [hash = '/', query = ''] = (location.hash.replace(/^#/, '') || '/').split('?');
    ctx.query = new URLSearchParams(query);
    root.replaceChildren();
    window.scrollTo(0, 0);
    try {
      const m = hash.match(/^\/p\/([\w-]+)$/);
      if (m) await renderReader(root, ctx, m[1]!);
      else if (hash === '/words') await renderWords(root, ctx);
      else if (hash === '/review') await renderReview(root, ctx);
      else if (hash === '/today') await renderToday(root, ctx);
      else if (hash === '/today/next') await goNextStep(ctx);
      else if (hash === '/part5') await renderPart5(root, ctx);
      else if (hash === '/wrong') await renderWrong(root, ctx);
      else if (hash === '/settings') await renderSettings(root, ctx);
      else await renderHome(root, ctx);
    } catch (e) {
      root.textContent = '화면을 여는 중 문제가 생겼습니다: ' + (e instanceof Error ? e.message : String(e));
    }
  };
  window.addEventListener('hashchange', () => void route());
  await route();
}
