import { expect, test } from '@playwright/test';

test('영어 글씨체: 영역별로 고르고, 예시가 바로 바뀌고, 저장하면 그 영역만 바뀐다', async ({ page }) => {
  await page.goto('./#/settings');

  // 기본값: 문제 = 시험지 글씨(Arial), 단어 = Source Serif
  await expect(page.getByLabel('시험지 글씨 (Arial)').and(page.locator('[name="font-question"]'))).toBeChecked();
  const wordPreview = page.locator('.font-preview[data-area="word"]');
  expect(await wordPreview.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Source Serif');

  // 단어 영역만 Atkinson으로 → 예시가 바로 바뀐다
  await page.locator('#font-word-atkinson').check();
  await expect(wordPreview).toHaveCSS('font-family', /Atkinson/);
  await expect(page.locator('.font-preview[data-area="reading"]')).toHaveCSS('font-family', /Source Serif/);
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.getByRole('heading', { name: '영어공부' })).toBeVisible(); // 저장 후 홈으로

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
