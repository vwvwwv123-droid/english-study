import type { Passage } from '../domain/types';

type PassageMeta = Omit<Passage, 'sentences'>;

export async function renderHome(root: HTMLElement): Promise<void> {
  root.innerHTML = '<h1>영어공부</h1><p class="muted">뼈대 (M1)</p><p id="status">콘텐츠 불러오는 중…</p>';
  const status = root.querySelector('#status')!;
  try {
    const res = await fetch('./content/passages.json');
    const data = (await res.json()) as { version: number; passages: PassageMeta[] };
    status.textContent = `콘텐츠 v${data.version} · 글 ${data.passages.length}개`;
    const list = document.createElement('ul');
    for (const p of data.passages) {
      const li = document.createElement('li');
      li.textContent = `${p.title} (${p.genre}, ${p.level}, ${p.wordCount}단어)`;
      list.append(li);
    }
    root.append(list);
  } catch {
    status.textContent = '콘텐츠를 불러오지 못했습니다. npm run content 를 먼저 실행했는지 확인하세요.';
  }
}
