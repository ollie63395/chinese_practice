import { expect, test, type Page } from '@playwright/test';
import { makeTeacher, otherDevice, seed, signUp, WORDS } from './helpers';

/** Opens a page fresh, as a student coming back to the app would, rather than from what's cached. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.reload();
}

test('a teacher gives homework to a class, and it follows who is in the class', async ({ page, browser }) => {
  // Three accounts on three devices: longer than most tests.
  test.slow();
  const tag = Date.now().toString(36);
  const className = `HSK 1 ${tag}`;
  const title = `Bài của lớp ${tag}`;
  const nameA = `Phạm Thị An ${tag}`;
  const nameB = `Đỗ Văn Bình ${tag}`;

  const studentA = await signUp(page, { name: nameA });
  const pageB = await otherDevice(browser, page);
  const studentB = await signUp(pageB, { name: nameB });
  const teacher = await otherDevice(browser, page);
  const teacherAccount = await signUp(teacher, { name: 'Cô Hoa' });
  await makeTeacher(teacherAccount.login);
  await seed(teacher, WORDS);

  // The teacher makes a class and puts A in it.
  await teacher.goto('/#/classes');
  await teacher.getByRole('button', { name: 'Tạo lớp' }).first().click();
  await teacher.locator('#class-name').fill(className);
  await teacher.locator('form').getByRole('button', { name: 'Tạo lớp' }).click();
  await expect(teacher.getByRole('heading', { name: className })).toBeVisible();
  await teacher.getByRole('button', { name: 'Thêm học viên' }).click();
  const adding = teacher.getByRole('region', { name: 'Thêm học viên vào lớp' });
  await adding.getByLabel('Tìm học viên').fill(studentA.login);
  await adding.getByRole('checkbox', { name: nameA }).check();
  await adding.getByRole('button', { name: 'Thêm 1 học viên' }).click();
  const members = teacher.getByRole('list', { name: 'Học viên trong lớp' });
  await expect(members).toContainText(nameA);

  // ...and gives the class homework, from the class's page.
  await teacher.getByRole('button', { name: /^Bài tập/ }).click();
  await teacher.getByRole('link', { name: 'Giao bài cho lớp này' }).click();
  const classChoices = teacher.getByRole('list', { name: 'Lớp', exact: true });
  await expect(classChoices.getByRole('checkbox', { name: new RegExp(className) })).toBeChecked();
  await teacher.locator('#assignment-title').fill(title);
  await teacher.getByRole('button', { name: '30 giây' }).click();
  await teacher.getByRole('button', { name: 'Giao bài', exact: true }).click();
  await expect(teacher.getByText('Đã giao bài cho 1 học viên')).toBeVisible();

  await open(page, '/#/assignments');
  await expect(page.getByRole('link', { name: title })).toBeVisible();

  // B joins from their own page, and gets the class's homework too.
  await teacher.goto('/#/students');
  await teacher.getByLabel('Tìm học viên').fill(studentB.login);
  await teacher.getByRole('link', { name: nameB }).click();
  await teacher.getByLabel('Thêm vào lớp').selectOption({ label: className });
  await expect(teacher.getByText(`Đã thêm ${nameB} vào lớp ${className}`)).toBeVisible();
  await expect(teacher.getByRole('region', { name: 'Lớp' })).toContainText(className);
  await open(pageB, '/#/assignments');
  await expect(pageB.getByRole('link', { name: title })).toBeVisible();

  // Taking A out of the class takes the homework away.
  await teacher.getByRole('link', { name: className }).click();
  await members.getByRole('button', { name: `Đưa ${nameA} ra khỏi lớp` }).click();
  await teacher.getByRole('dialog').getByRole('button', { name: 'Đưa ra khỏi lớp' }).click();
  await expect(members).not.toContainText(nameA);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chưa có bài tập nào' })).toBeVisible();

  // The assignment's page lists who has it now, through which class.
  await teacher.getByRole('button', { name: /^Bài tập/ }).click();
  await teacher.getByRole('link', { name: title }).click();
  const roster = teacher.getByRole('list', { name: 'Học viên', exact: true });
  await expect(roster.getByRole('listitem')).toHaveCount(1);
  await expect(roster).toContainText(nameB);
  await expect(roster).toContainText(className);

  // An archived class is no longer offered for new homework.
  await teacher.getByRole('link', { name: className }).click();
  await teacher.getByRole('button', { name: 'Lưu trữ' }).click();
  await expect(teacher.getByRole('status').filter({ hasText: 'đã được lưu trữ' })).toBeVisible();
  await teacher.goto('/#/assignments/new');
  await expect(teacher.locator('#assignment-title')).toBeVisible();
  await expect(classChoices.getByRole('checkbox', { name: new RegExp(className) })).toHaveCount(0);

  await pageB.context().close();
  await teacher.context().close();
});
