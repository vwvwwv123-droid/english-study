import { expect, test } from '@playwright/test';

test('동기화: 로그인 전에는 로그인 칸만 보이고, 앱은 서버 없이 그대로 쓴다', async ({ page }) => {
  // 로그인 전에는 서버에 아무 요청도 보내지 않는다
  const serverCalls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('supabase.co')) serverCalls.push(r.url()); });

  await page.goto('./#/p/p001');
  await page.locator('button.w.key').first().click();
  await page.locator('.senses li.here button').click();
  await expect(page.locator('.toast')).toHaveText('단어장에 담았어요');

  await page.goto('./#/settings');
  const box = page.locator('.sync-box');
  await expect(box.getByRole('heading', { name: '폰 ↔ PC 동기화' })).toBeVisible();
  await box.getByRole('button', { name: '로그인' }).click();
  await expect(box.getByRole('alert')).toHaveText('이메일과 비밀번호를 넣어 주세요');
  expect(serverCalls).toEqual([]);
});
