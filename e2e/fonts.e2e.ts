import { expect, test } from '@playwright/test';

test('영어 글씨체: 화살표로 펼쳐 영역별로 고르고, 예시와 그 영역만 바로 바뀐다', async ({ page }) => {
  await page.goto('./#/settings');

  await expect(page.locator('.font-preview:visible')).toHaveCount(0); // 처음에는 다 접혀 있다
  await page.getByRole('button', { name: /^문제/ }).click();

  // 기본값: 문제 = 시험지 글씨(Arial), 단어 = Source Serif
  await expect(page.getByLabel('시험지 글씨 (Arial)').and(page.locator('[name="font-question"]'))).toBeChecked();
  await page.getByRole('button', { name: /^단어 S/ }).click();
  await expect(page.locator('.font-preview:visible')).toHaveCount(1); // 하나만 펼쳐진다
  const wordPreview = page.locator('.font-preview[data-area="word"]');
  expect(await wordPreview.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Source Serif');

  // 단어 영역만 Atkinson으로 → 예시가 바로 바뀐다
  await page.locator('#font-word-atkinson').check();
  await expect(wordPreview).toHaveCSS('font-family', /Atkinson/);
  await expect(page.locator('.font-preview[data-area="reading"]')).toHaveCSS('font-family', /Source Serif/);
  await page.getByRole('link', { name: '홈으로' }).click();
  await expect(page.getByRole('heading', { name: '영어공부' })).toBeVisible();

  // 읽기 화면: 지문은 그대로, 단어 뜻 창의 단어는 Atkinson
  await page.goto('./#/p/p001');
  expect(await page.locator('.passage .sent').first().evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Source Serif');
  await page.locator('button.w.key').first().click();
  await expect(page.locator('.sheet-word').first()).toHaveCSS('font-family', /Atkinson/);

  // 새로고침해도 유지
  await page.reload();
  await page.locator('button.w.key').first().click();
  await expect(page.locator('.sheet-word').first()).toHaveCSS('font-family', /Atkinson/);

  // Part 5 문제는 시험지 글씨
  await page.goto('./#/part5');
  await expect(page.locator('.blank-sent')).toHaveCSS('font-family', /^Arial/);
});
