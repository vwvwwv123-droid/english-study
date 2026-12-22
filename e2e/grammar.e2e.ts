import { expect, test } from '@playwright/test';

interface Q { stem: string; answer: number; target: { lessonNo: number } }

test('문법 문제: 강의를 골라 그 강의 문제만 풀고, 결과가 목록에 남는다', async ({ page }) => {
  await page.goto('./');
  const questions = ((await (await page.request.get('./content/grammar.json')).json()) as { questions: Q[] }).questions;
  await page.getByRole('link', { name: /문법 문제/ }).click();
  const lesson = page.getByRole('link', { name: /7강 조동사/ });
  await expect(lesson).toContainText('아직 안 풀었어요');
  await lesson.click();

  for (let i = 0; i < 5; i++) {
    await expect(page.getByText(`${i + 1} / 5`)).toBeVisible();
    const stem = await page.locator('.blank-sent').textContent();
    const q = questions.find((x) => x.stem === stem)!;
    expect(q.target.lessonNo).toBe(7);
    // 첫 문제만 틀린다
    await page.locator('.choice').nth(i === 0 ? (q.answer + 1) % 4 : q.answer).click();
    await expect(page.locator('.lesson-rule')).toContainText('7강');
    await page.getByRole('button', { name: i === 0 ? '자리를 몰랐어요' : '다음 문제' }).click();
  }
  await expect(page.getByText('5문제 중 4개 맞혔어요')).toBeVisible();
  await page.getByRole('link', { name: '다른 강의 고르기' }).click();
  await expect(lesson).toContainText('5개 중 4개 맞힘');
});
