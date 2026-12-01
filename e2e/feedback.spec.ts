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
  await signUp(page, { name });
  await seed(page, WORDS, [seedPractice(WORDS, 3, `${FIRST_LINE}\n\n${SECOND_LINE}`)]);

  const teacher = await otherDevice(browser, page);
  const teacherAccount = await signUp(teacher, { name: 'Cô Thu' });
  await makeTeacher(teacherAccount.login);

  // The session waits in the teacher's list of sessions needing feedback.
  await open(teacher, '/#/feedback');
  const inbox = teacher.getByRole('list', { name: 'Buổi cần nhận xét' });
  const row = inbox.getByRole('listitem').filter({ hasText: name });
  await expect(row).toContainText(FIRST_LINE);
  await row.getByRole('link', { name }).click();

  // The teacher comments on the second line of the notes.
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

  // Answered, it leaves the list.
  await open(teacher, '/#/feedback');
  await expect(teacher.getByRole('heading', { name: 'Cần nhận xét' })).toBeVisible();
  await expect(row).toHaveCount(0);

  // The student is told on the home page and in the menu, until they read it.
  await open(page, '/');
  const newFeedback = page.getByRole('region', { name: /Nhận xét mới từ giáo viên/ });
  await expect(newFeedback).toContainText('Cô Thu');
  await expect(newFeedback).toContainText('Nên viết: 我和朋友一起吃饭。');
  const history = nav(page).getByRole('link', { name: 'Lịch sử', exact: true });
  await expect(history).toHaveAccessibleDescription('có nhận xét mới');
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
  await expect(history).toHaveAccessibleDescription('');
  await page.goto('/#/history');
  await expect(items(page)).toContainText('2 nhận xét');

  // The reply brings the session back to the teacher's list.
  await open(teacher, '/#/feedback');
  await expect(row).toContainText('Học viên trả lời: Em cảm ơn cô!');

  // Marked as looked at, it goes, and can be brought back.
  const markButton = row.getByRole('button', { name: `Đánh dấu đã xem buổi luyện của ${name}` });
  await markButton.click();
  await expect(teacher.getByRole('status').filter({ hasText: `Đã đánh dấu đã xem buổi luyện của ${name}` })).toBeVisible();
  await expect(row).toHaveCount(0);
  await teacher.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(row).toHaveCount(1);
  await markButton.click();
  await expect(row).toHaveCount(0);
  await teacher.context().close();
});
