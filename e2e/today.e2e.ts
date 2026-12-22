import { expect, test, type Page } from '@playwright/test';

interface Q { stem: string; choices: string[]; answer: number }

/** 화면에 나온 문제의 정답 번호 (콘텐츠 파일에서 찾는다) */
async function answerOf(page: Page, questions: Q[]): Promise<number> {
  const shown = (await page.locator('.blank-sent').textContent())!;
  const q = questions.find((x) => x.stem === shown);
  if (!q) throw new Error('문제를 못 찾음: ' + shown);
  return q.answer;
}

test('목표 설정 → 홈에 목표와 D-day', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-21T10:00:00') });
  await page.goto('./');
  await expect(page.getByRole('link', { name: '목표 점수·시험 날짜 정하기' })).toBeVisible();
  await page.getByRole('link', { name: '설정' }).click();

  // 수험표를 펼쳐서 고치면 저장 버튼 없이 바로 저장된다
  await page.getByRole('button', { name: /목표 정하기/ }).click();
  await page.getByRole('button', { name: '800', exact: true }).click();
  await page.getByLabel('시험 날짜').fill('2027-03-21');
  await expect(page.locator('.ticket')).toContainText('800점');
  await expect(page.locator('.ticket')).toContainText('D-90');
  await page.getByRole('link', { name: '홈으로' }).click();
  await expect(page.locator('.goal-score')).toHaveText('800점');
  await expect(page.locator('.dday')).toHaveText('D-90');

  // 새로고침해도 남는다
  await page.reload();
  await expect(page.locator('.dday')).toHaveText('D-90');
});

test('오늘 할 일: 새 글 → Part 5 → 끝, 틀린 문제는 오답 노트로', async ({ page }) => {
  const load = async (f: string) => ((await (await page.request.get(`./content/${f}.json`)).json()) as { questions: Q[] }).questions;
  const questions = [...(await load('part5')), ...(await load('grammar'))];

  // Part 5는 2문제로 줄여 둔다
  await page.goto('./#/settings');
  await page.getByRole('button', { name: /^Part 5/ }).click();
  await page.getByLabel('Part 5 직접 입력').fill('2');
  await page.getByRole('button', { name: '이만큼 할게요' }).click();
  await page.getByRole('link', { name: '홈으로' }).click();

  // 담은 단어가 없으니 복습은 끝난 것으로
  await expect(page.locator('.trio a').first()).toContainText('할 게 없어요');
  await expect(page.locator('.trio a.now')).toContainText('이메일 읽기');
  await page.locator('.trio a.now').click();

  // 새 글: 다 읽었어요 → 다음 단계
  await page.getByRole('button', { name: '다 읽었어요' }).click();
  await expect(page.getByRole('button', { name: '읽음 ✓' })).toBeDisabled();
  await page.getByRole('link', { name: '다음 단계 →' }).click();

  // Part 5 첫 문제: 일부러 틀리고 원인 고르기
  await expect(page.getByText('빈칸에 들어갈 말은?')).toBeVisible();
  await expect(page.locator('.choice')).toHaveCount(4);
  const a1 = await answerOf(page, questions);
  const firstStem = (await page.locator('.blank-sent').textContent())!;
  await page.locator('.choice').nth((a1 + 1) % 4).click();
  await expect(page.getByText('아쉬워요')).toBeVisible();
  // 품사 문제면 단어 가족(정답 하나만 형광펜), 문법 문제면 강의 규칙이 나온다
  await expect(page.locator('.family > div.on, .lesson-rule')).toHaveCount(1);
  await page.getByRole('button', { name: '해석이 꼬였어요' }).click();

  // 둘째 문제: 맞히기
  // 다음 문제: 빈칸이 다시 비어 있다
  await expect(page.locator('.blank-sent .gap')).toHaveText('_____');
  await expect(page.locator('.blank-sent')).not.toHaveText(firstStem);
  await page.locator('.choice').nth(await answerOf(page, questions)).click();
  await expect(page.getByText('맞았어요')).toBeVisible();
  await page.getByRole('button', { name: '다음 문제' }).click();
  await expect(page.getByText('2문제 중 1개 맞혔어요')).toBeVisible();

  await page.getByRole('link', { name: '다음 단계 →' }).click();
  await expect(page.getByText('오늘 할 일, 다 끝냈어요')).toBeVisible();

  // 오답 노트 → 다시 풀어 맞히면 빠진다
  await page.goto('./#/wrong');
  await expect(page.locator('.wrong-group')).toContainText('해석이 꼬였어요 1');
  await page.getByRole('link', { name: '다시 풀기' }).click();
  await expect(page.locator('.blank-sent')).toHaveText(firstStem);
  await page.locator('.choice').nth(a1).click();
  await page.getByRole('button', { name: '다음 문제' }).click();
  await page.goto('./#/wrong');
  await expect(page.getByText('틀린 문제가 없어요.')).toBeVisible();
  await page.goto('./');
  await expect(page.getByRole('link', { name: /내 단어장/ })).toBeVisible();
  await expect(page.getByText('지난번에 틀린')).toHaveCount(0);
});
