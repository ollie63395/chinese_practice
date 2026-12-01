import { expect, test, type Page } from '@playwright/test';
import { items, makeTeacher, nav, otherDevice, seed, seedPractice, signUp, WORDS } from './helpers';

/** Opens a page fresh, as someone coming back to the app would, rather than from what's cached. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.reload();
}

const FIRST_LINE = 'Hôm qua tôi đi 学校.';
const SECOND_LINE = 'Tôi 吃 cơm với bạn.';

test('a teacher comments on a line of a student’s notes, and the student reads it and replies', async ({ page, browser }) => {
  test.slow();
  const name = `Ngô Thị Lan ${Date.now().toString(36)}`;
  const student = await signUp(page, { name });
  await seed(page, WORDS, [seedPractice(WORDS, 3, `${FIRST_LINE}\n\n${SECOND_LINE}`)]);

  const teacher = await otherDevice(browser, page);
  const teacherAccount = await signUp(teacher, { name: 'Cô Thu' });
  await makeTeacher(teacherAccount.login);
  await teacher.reload();

  // The teacher opens the session from the student's history, and comments on the second line.
  await teacher.goto('/#/students');
  await teacher.getByLabel('Tìm học viên').fill(student.login);
  await teacher.getByRole('link', { name }).click();
  await teacher.getByRole('button', { name: /^Lịch sử luyện tập/ }).click();
  await items(teacher).getByRole('link').click();
  const lines = teacher.getByRole('list', { name: 'Các dòng ghi chú' });
  await expect(lines.getByRole('listitem')).toHaveCount(2);
  await lines.getByRole('button', { name: SECOND_LINE }).click();
  await expect(teacher.getByText(`Về dòng: “${SECOND_LINE}”`)).toBeVisible();
  await teacher.getByLabel('Nhận xét mới').fill('Nên viết: 我和朋友一起吃饭。');
  await teacher.getByRole('button', { name: 'Gửi nhận xét' }).click();
  const thread = teacher.getByRole('list', { name: 'Các nhận xét' });
  await expect(thread).toContainText('Nên viết: 我和朋友一起吃饭。');
  await expect(thread.getByRole('blockquote')).toHaveText(SECOND_LINE);
  await expect(lines.getByRole('button', { name: `${SECOND_LINE} (1 nhận xét)` })).toBeVisible();

  // The student is told on the home page and in the menu, until they read it.
  await open(page, '/');
  const newFeedback = page.getByRole('region', { name: /Nhận xét mới từ giáo viên/ });
  await expect(newFeedback).toContainText('Cô Thu');
  await expect(newFeedback).toContainText('Nên viết: 我和朋友一起吃饭。');
  await expect(nav(page).getByRole('link', { name: /Lịch sử \(có nhận xét mới\)/ })).toBeVisible();
  await newFeedback.getByRole('link', { name: /^Buổi luyện/ }).click();
  const studentThread = page.getByRole('list', { name: 'Các nhận xét' });
  await expect(studentThread.getByRole('listitem')).toContainText('Mới');
  await expect(studentThread.getByText('Giáo viên')).toBeVisible();

  // ...and replies.
  await page.getByLabel('Nhận xét mới').fill('Em cảm ơn cô!');
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(studentThread.getByRole('listitem')).toHaveCount(2);
  await expect(studentThread.getByRole('listitem').last()).toContainText('Bạn');

  await open(page, '/');
  await expect(page.getByRole('region', { name: /Nhận xét mới từ giáo viên/ })).toHaveCount(0);
  await expect(nav(page).getByRole('link', { name: 'Lịch sử', exact: true })).toBeVisible();
  await page.goto('/#/history');
  await expect(items(page)).toContainText('2 nhận xét');

  await teacher.reload();
  await expect(thread).toContainText('Em cảm ơn cô!');
  await teacher.context().close();
});
