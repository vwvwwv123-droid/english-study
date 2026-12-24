import { expect, test, type Browser, type Page } from '@playwright/test';

// 일부러 망가뜨린 단어장 사진을 만들어 올린다. 한글 글꼴(맑은 고딕)이 있는 컴퓨터에서 돌린다.
test.describe.configure({ mode: 'parallel', timeout: 120_000 });

const ROWS: [string, string][] = [['abandon', '버리다, 포기하다'], ['accurate', '정확한'], ['brochure', '안내 책자'], ['candidate', '지원자, 후보자'], ['deadline', '마감일, 기한'], ['maintain', '유지하다']];
const table = `<table style="width:100%;font-size:26px;border-collapse:collapse">${ROWS.map(([e, k], i) => `<tr><td>${i + 1}</td><td style="padding:14px"><b>${e}</b></td><td>${k}</td></tr>`).join('')}</table>`;
const SHADOW = '<div style="position:absolute;inset:0;background:linear-gradient(115deg,transparent 35%,rgba(0,0,0,.6) 55%)"></div>';

async function photo(browser: Browser, sheet: string, css = '', over = ''): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1.5 });
  await page.setContent(`<body style="margin:0;background:#6b5744;overflow:hidden"><div style="position:absolute;left:100px;top:90px;width:620px;padding:36px;background:#fbf9f3;font-family:'Malgun Gothic','Noto Sans KR';line-height:1.5;${css}">${sheet}</div>${over}`);
  const shot = await page.screenshot({ type: 'jpeg', quality: 75 });
  await page.close();
  return shot;
}
async function upload(page: Page, buffer: Buffer): Promise<void> {
  await page.goto('./#/words');
  await page.getByRole('link', { name: '단어장 사진으로 담기' }).click();
  await page.locator('input[type=file]').last().setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer });
  await expect(page.locator('.found > li').first()).toBeVisible({ timeout: 100_000 });
}
const words = (page: Page) => page.locator('.found strong').allTextContents();

for (const [name, css, over] of [
  ['비스듬하고 그림자 진 표', 'transform:perspective(1000px) rotateY(-14deg) rotateX(14deg) rotateZ(4deg)', SHADOW],
  ['옆으로 돌아간 표', 'transform:rotate(90deg)', ''],
  ['흐린 표', 'filter:blur(1.2px);transform:rotate(-3deg)', ''],
] as const) {
  test(`${name}도 단어를 모두 찾는다`, async ({ page, browser }) => {
    await upload(page, await photo(browser, table, css, over));
    expect(await words(page)).toEqual(ROWS.map(([e]) => e));
    await expect(page.locator('.found > li', { hasText: 'accurate' })).toContainText('정확한');
  });
}

test('확인하고, 고치고, 담고, 예문과 함께 단어장에 남는다', async ({ page, browser }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const sheet = `<div style="font-size:24px"><b>abandon</b><div>v. 버리다</div><div>He had to abandon the project.</div><div>그는 그 프로젝트를 포기해야 했다.</div><br>
    <b>modem</b><div>현대의</div><div>It is a modern building.</div><div>그것은 현대적인 건물이다.</div><br><b>flurn</b><div>없는 단어</div></div>`;
  await upload(page, await photo(browser, sheet));
  // 사전에 없는 단어는 골라지지 않은 채 "확인"이 붙는다
  const odd = page.locator('.found > li', { hasText: '없는 단어' });
  await expect(odd.getByText('확인', { exact: true })).toBeVisible();
  await expect(odd.getByRole('checkbox')).not.toBeChecked();
  await expect(page.locator('.found > li', { hasText: 'modem' }).getByText('확인', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /확인할 단어/ }).click();
  await expect(page.locator('.found > li.on')).toBeVisible();
  // 펼친 카드의 맨 위(단어 칸)가 고정된 사진 밑에 가리지 않는다
  await expect.poll(async () => {
    const photo = (await page.locator('.photo-side').boundingBox())!, card = (await page.locator('.found > li.on').boundingBox())!;
    return card.y - (photo.y + photo.height);
  }).toBeGreaterThanOrEqual(-1);
  await page.getByRole('button', { name: 'modern', exact: true }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/scan-open.png' });
  await page.getByRole('button', { name: '이대로 맞아요' }).click();
  if (!(await odd.locator('textarea').first().isVisible())) await odd.locator('.found-main').click();
  await odd.locator('textarea').first().fill('return');
  await odd.getByRole('button', { name: '이대로 맞아요' }).click();
  // 남은 확인은 그대로 받아들인다
  while (await page.getByRole('button', { name: /확인할 단어/ }).isVisible()) {
    await page.getByRole('button', { name: /확인할 단어/ }).click();
    await page.getByRole('button', { name: '이대로 맞아요' }).click();
  }
  await page.getByRole('button', { name: '3개 담기' }).click();
  await expect(page.locator('ul.words > li')).toHaveCount(3);
  await expect(page.locator('ul.words')).toContainText('modern');
  await expect(page.locator('ul.words')).toContainText('He had to abandon the project.');

  // 지난 기록에 읽은 그대로와 고친 값이 남는다. 같은 사진을 또 올리면 "이미 있음"
  await page.reload();
  await page.getByRole('link', { name: '단어장 사진으로 담기' }).click();
  await page.getByText('지난 사진 기록 1개').click();
  await page.getByText(/3개 담음/).click();
  await expect(page.locator('.past')).toContainText('return');
  expect(errors).toEqual([]);
});

test('네모로 고른 곳만 다시 읽어 칸에 넣는다', async ({ page, browser }) => {
  await upload(page, await photo(browser, table));
  await page.locator('.found-main', { hasText: 'accurate' }).click();
  await page.getByRole('button', { name: '전체 보기' }).click();
  await page.getByRole('button', { name: '골라서 다시 읽기' }).click();
  const b = (await page.locator('.scan-photo').boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.08);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.75, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: '뜻에 넣기' })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: '뜻에 넣기' }).click();
  await expect(page.locator('.found > li.on textarea').nth(1)).not.toHaveValue('정확한');
});

test('한 번 받은 뒤에는 인터넷 없이도 읽는다', async ({ page, browser, context }) => {
  const shot = await photo(browser, table);
  await upload(page, shot);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.goto('./#/');
  await upload(page, shot);
  expect(await words(page)).toContain('candidate');
});
