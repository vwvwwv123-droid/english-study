import { expect, test } from '@playwright/test';

test('글을 읽고, 단어를 눌러 담고, 단어장에서 본다', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('link', { name: /내 단어장 ?0개/ })).toBeVisible();

  // 읽기 탭 → 글 종류로 거르기
  await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '읽기' }).click();
  await page.getByRole('button', { name: '광고' }).click();
  await expect(page.locator('.passages li')).toHaveCount(1);
  await page.getByText('Spring Sale at Green Home').click();

  // order (동사 자리)를 누르면 "이 문장에서" 주문하다가 맨 위
  await page.locator('button.w', { hasText: /^order$/ }).click();
  const here = page.locator('.senses li.here');
  await expect(here).toContainText('이 문장에서');
  await expect(here).toContainText('주문하다');
  await here.getByRole('button', { name: '담기' }).click();
  await expect(here.getByRole('button', { name: '담김 ✓' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('button.w.saved', { hasText: /^order$/ })).toBeVisible();

  // 짝지어지지 않은 단어도 사전에서 찾는다 (store는 사전에 없음 → 직접 입력 안내)
  await page.locator('button.w', { hasText: /^store$/ }).click();
  await expect(page.getByText('앱 사전에 아직 없는 단어예요.')).toBeVisible();
  await page.getByRole('link', { name: '직접 입력해서 담기' }).click();

  // 직접 입력: 칸에 store가 미리 들어가 있다
  await expect(page.getByPlaceholder('영어 단어 (예: deadline)')).toHaveValue('store');
  await page.getByPlaceholder('뜻 (사전에 없을 때)').fill('가게, 매장');
  await page.getByRole('button', { name: '담기', exact: true }).click();

  // 단어장: 2개, order는 읽던 문장과 함께
  await expect(page.locator('ul.words > li')).toHaveCount(2);
  await expect(page.locator('ul.words')).toContainText('Visit our store on Main Street');

  // 새로고침해도 남아 있다 (기기 저장)
  await page.reload();
  await expect(page.locator('ul.words > li')).toHaveCount(2);

  // 해석 보기
  await page.goto('./#/p/p002');
  await page.getByRole('button', { name: '해석 보기' }).click();
  await expect(page.getByText('양해해 주셔서 감사합니다.')).toBeVisible();
});
