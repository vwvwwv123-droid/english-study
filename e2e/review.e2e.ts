import { expect, test } from '@playwright/test';

test('담은 단어를 퀴즈로 복습하고, 다음 날짜가 정해진다', async ({ page }) => {
  // 단어 하나 담기 (광고 글의 order = 주문하다)
  await page.goto('./');
  await expect(page.getByRole('link', { name: /단어 복습.*할 게 없어요/ })).toBeVisible();
  await page.goto('./#/read');
  await page.getByRole('button', { name: '광고' }).click();
  await page.getByText('Spring Sale at Green Home').click();
  await page.locator('button.w', { hasText: /^order$/ }).click();
  await page.locator('.senses li.here').getByRole('button', { name: '담기' }).click();
  await expect(page.locator('.senses li.here').getByRole('button', { name: '담김 ✓' })).toBeDisabled();
  await page.keyboard.press('Escape');

  // 홈에 복습 1
  await page.goto('./');
  await page.getByRole('link', { name: /단어 복습 ?1/ }).click();

  // 처음엔 뜻 고르기. 담을 때 문장도 같이 보인다
  await expect(page.getByText('여기서 무슨 뜻일까요?')).toBeVisible();
  await expect(page.locator('.q-word')).toHaveText('order');
  await expect(page.locator('.quiz')).toContainText('Visit our store on Main Street');
  await expect(page.locator('.choice')).toHaveCount(4);
  await page.locator('.choice', { hasText: /^주문하다$/ }).click();
  await expect(page.getByText('맞았어요')).toBeVisible();

  // 맞히면 기억난 정도 + 다음 간격
  await expect(page.locator('.rate')).toHaveCount(3);
  await expect(page.locator('.rate', { hasText: '알고 있었어요' })).toContainText('일 뒤');
  await page.locator('.rate', { hasText: '알고 있었어요' }).click();
  await expect(page.getByText('오늘 복습 끝')).toBeVisible();

  // 새로고침해도 복습 0 (기기에 저장됨)
  await page.goto('./');
  await page.reload();
  await expect(page.getByRole('link', { name: /단어 복습.*다 했어요/ })).toBeVisible();
  await page.getByRole('link', { name: /단어 복습.*다 했어요/ }).click();
  await expect(page.getByText('지금 복습할 단어가 없어요.')).toBeVisible();
  await expect(page.getByText(/다음 복습:/)).toBeVisible();
});

test('며칠 뒤에는 원래 문장 빈칸, 틀리면 10분 뒤', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-20T10:00:00') });
  await page.goto('./#/p/p001');
  await page.locator('button.w.key').first().click();
  const here = page.locator('.senses li.here');
  const ko = (await here.locator('.ko-mean').textContent())!;
  await here.getByRole('button', { name: '담기' }).click();
  await expect(here.getByRole('button', { name: '담김 ✓' })).toBeDisabled();

  // 첫 복습: 뜻 고르기 → 알아요
  await page.goto('./#/review');
  await page.locator('.choice', { hasText: new RegExp('^' + ko.replace(/[.*+?^$()|[\]\\]/g, '\\$&') + '$') }).click();
  await page.locator('.rate', { hasText: '알고 있었어요' }).click();
  await expect(page.getByText('오늘 복습 끝')).toBeVisible();

  // 30일 뒤: 빈칸 문제
  await page.clock.setSystemTime(new Date('2027-01-19T10:00:00'));
  await page.reload();
  await expect(page.getByText('빈칸에 들어갈 단어를 쓰세요')).toBeVisible();
  await expect(page.locator('.gap')).toBeVisible();
  await page.getByLabel('빈칸에 들어갈 단어').fill('wrongword');
  await page.getByRole('button', { name: '확인' }).click();
  await expect(page.getByText('아쉬워요')).toBeVisible();
  await expect(page.getByText('정답:')).toBeVisible();
  await expect(page.locator('.rate')).toHaveCount(1);
  await expect(page.locator('.rate')).toContainText('10분 뒤');
  await page.locator('.rate', { hasText: '다시 보기' }).click();
  await expect(page.getByText('오늘 복습 끝')).toBeVisible();

  // 11분 뒤 다시 나온다
  await page.clock.setSystemTime(new Date('2027-01-19T10:12:00'));
  await page.goto('./');
  await expect(page.getByRole('link', { name: /단어 복습 ?1/ })).toBeVisible();
});
