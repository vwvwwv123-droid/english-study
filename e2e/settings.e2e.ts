import { expect, test } from '@playwright/test';

test('하루 목표량: 판이 올라오고, 굴리거나 직접 넣고, 취소하면 그대로', async ({ page }) => {
  await page.goto('./#/settings');
  const words = page.locator('.daily button').first();
  const sheet = page.getByRole('dialog');
  await expect(words).toContainText('50개');

  // 손가락으로 두 칸 밀어 올리기: 50 → 60
  await words.click();
  await expect(page.locator('.daily-sheet.up')).toBeVisible();
  await page.waitForTimeout(400); // 다 올라온 뒤
  const box = (await sheet.locator('.reel').first().boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + 150;
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let k = 1; k <= 12; k++) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - k * 9 }] });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(80);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(sheet.getByLabel('단어 복습 직접 입력')).toHaveValue('60');

  // 직접 입력: 숫자가 아닌 글자는 빠지고, 위의 숫자도 따라온다
  await sheet.getByLabel('글 읽기 직접 입력').fill('3편');
  await sheet.getByLabel('Part 5 직접 입력').fill('999');
  await expect(sheet.getByLabel('Part 5 직접 입력')).toHaveValue('100');
  await sheet.getByLabel('Part 5 직접 입력').fill('37');
  await expect(sheet.getByRole('spinbutton', { name: 'Part 5' })).toHaveAttribute('aria-valuenow', '37');
  await sheet.getByRole('button', { name: '이만큼 할게요' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('.daily')).toHaveText(/60개.*3편.*37문제/);

  // 새로고침해도 남고, 취소·Esc는 바꾸지 않는다
  await page.reload();
  await expect(page.locator('.daily')).toHaveText(/60개.*3편.*37문제/);
  for (const how of ['취소', 'Esc']) {
    await words.click();
    await sheet.getByLabel('단어 복습 직접 입력').fill('5');
    if (how === 'Esc') await page.keyboard.press('Escape');
    else await sheet.getByRole('button', { name: '취소' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(words).toContainText('60개');
  }
});

test('목표: 막대로 바꾸고, 비우면 홈에서도 사라진다', async ({ page }) => {
  await page.goto('./#/settings');
  await page.getByRole('button', { name: /목표 정하기/ }).click();
  await page.getByLabel('목표 점수').fill('855');
  await expect(page.locator('.ticket')).toContainText('855점');
  await page.goto('./#/');
  await expect(page.locator('.goal-score')).toHaveText('855점');
  await page.goto('./#/settings');
  await page.getByRole('button', { name: /목표 고치기/ }).click();
  await page.getByRole('button', { name: '목표 비우기' }).click();
  await page.getByRole('link', { name: '홈으로' }).click();
  await expect(page.getByRole('link', { name: '목표 점수·시험 날짜 정하기' })).toBeVisible();
});
