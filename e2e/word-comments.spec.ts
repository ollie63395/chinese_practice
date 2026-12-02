import { expect, test, type Page } from '@playwright/test';
import { items, makeTeacher, nav, otherDevice, seed, signUp, WORDS } from './helpers';

/** Opens a page fresh, as someone coming back to the app would, rather than from what's cached. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.reload();
}

test('a teacher comments on a word in a student’s bank, and the student reads it and replies', async ({ page, browser }) => {
  test.slow();
  const name = `Bùi Thị Mai ${Date.now().toString(36)}`;
  const student = await signUp(page, { name });
  // Skip the shared animal words other tests use, so this student's bank doesn't muddy theirs.
  await seed(page, WORDS.slice(2));

  const teacher = await otherDevice(browser, page);
  const teacherAccount = await signUp(teacher, { name: 'Thầy Phong' });
  await makeTeacher(teacherAccount.login);
  await teacher.reload();

  // The teacher opens the student, opens the word 学校, and comments on it.
  await teacher.goto('/#/students');
  await teacher.getByLabel('Tìm học viên').fill(student.login);
  await teacher.getByRole('link', { name }).click();
  await expect(teacher.getByRole('heading', { name })).toBeVisible();
  await teacher.getByRole('link', { name: /学校/ }).click();
  await expect(teacher.getByRole('heading', { name: '学校' })).toBeVisible();
  const wordUrl = teacher.url();
  await teacher.getByLabel('Nhận xét mới').fill('Thanh điệu: xuéxiào, không phải xuēxiao.');
  await teacher.getByRole('button', { name: 'Gửi nhận xét' }).click();
  const thread = teacher.getByRole('list', { name: 'Các nhận xét' });
  await expect(thread).toContainText('Thanh điệu: xuéxiào');

  // The student is told on the home page and on the Từ vựng menu item, until they read it.
  await open(page, '/');
  const newFeedback = page.getByRole('region', { name: /Nhận xét mới từ giáo viên/ });
  await expect(newFeedback).toContainText('Từ 学校');
  await expect(newFeedback).toContainText('Thầy Phong');
  const vocab = nav(page).getByRole('link', { name: 'Từ vựng', exact: true });
  await expect(vocab).toHaveAccessibleDescription('có nhận xét mới');
  await newFeedback.getByRole('link', { name: /^Từ 学校/ }).click();

  // On the word's page the student sees the comment as new, and replies.
  const studentThread = page.getByRole('list', { name: 'Các nhận xét' });
  await expect(studentThread.getByRole('listitem')).toContainText('Mới');
  await expect(studentThread.getByText('Giáo viên')).toBeVisible();
  await page.getByLabel('Nhận xét mới').fill('Em cảm ơn thầy ạ!');
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(studentThread.getByRole('listitem')).toHaveCount(2);

  // The alert clears, and the word card keeps a comment count.
  await open(page, '/');
  await expect(page.getByRole('region', { name: /Nhận xét mới từ giáo viên/ })).toHaveCount(0);
  await expect(vocab).toHaveAccessibleDescription('');
  await page.goto('/#/words');
  await expect(items(page).filter({ hasText: '学校' })).toContainText('2 nhận xét');

  // The teacher is notified: the home page shows a "Trả lời mới từ học viên" section.
  await open(teacher, '/');
  await expect(teacher.getByRole('region', { name: /Trả lời mới từ học viên/ })).toBeVisible();

  // On the word, the reply shows and the review control offers to mark it seen; doing so clears it.
  await teacher.goto(wordUrl);
  await teacher.reload();
  await expect(thread).toContainText('Em cảm ơn thầy ạ!');
  await teacher.getByRole('button', { name: 'Đánh dấu đã xem' }).click();
  await expect(teacher.getByRole('button', { name: 'Bỏ đánh dấu' })).toBeVisible();
  await teacher.context().close();
});
