// The app's data functions against local Supabase (`npm run test:db`), signed in as a fresh account.
import { createClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createBackup, parseBackup, readBackup, restoreBackup } from '../lib/backup';
import { supabase } from '../lib/supabase';
import { fetchAssignments, saveAssignment, type AssignmentDraft } from './assignments';
import { addClassMembers, createClass, deleteClass, fetchClasses, removeClassMember, setClassArchived, updateClass } from './classes';
import { listImages, loadImage } from './images';
import { addPractice, fetchPractices } from './practices';
import { deleteWord, deleteWords, fetchWord, fetchWords, importWords, removeWordImages, restoreWords, saveWord, undoImport } from './words';

const png = (label: string) => new Blob([label], { type: 'image/png' });
const draft = { word: '猫', reading: 'māo', meaning: 'mèo', sampleSentence: '我有一只猫。', tags: ['động vật'] };

async function signUpFresh(): Promise<string> {
  const email = `data-${Math.random().toString(36).slice(2, 10)}@example.com`;
  const { data, error } = await supabase.auth.signUp({ email, password: 'mat-khau-1', options: { data: { display_name: 'Thử' } } });
  if (error) throw error;
  return data.user!.id;
}

let me: string;

beforeAll(async () => {
  me = await signUpFresh();
});

describe('saveWord', () => {
  it('creates a word with timestamps', async () => {
    const word = await saveWord(draft);
    expect(await fetchWord(me, word.id)).toMatchObject({ ...draft, id: word.id });
    expect(word.createdAt).toBeGreaterThan(0);
    expect(word.imagePath).toBeUndefined();
  });

  it('keeps the creation time when updating', async () => {
    const created = await saveWord(draft);
    const updated = await saveWord({ ...draft, meaning: 'con mèo' }, created.id);
    expect(updated.createdAt).toBe(created.createdAt);
    expect((await fetchWord(me, created.id))?.meaning).toBe('con mèo');
  });

  it('stores, keeps, replaces and removes the picture', async () => {
    const created = await saveWord({ ...draft, image: png('first') });
    const firstPath = created.imagePath!;
    expect(firstPath.startsWith(`${me}/`)).toBe(true);
    expect(await (await loadImage(firstPath)).text()).toBe('first');

    // `image: undefined` leaves the picture alone.
    const kept = await saveWord({ ...draft, meaning: 'mèo con' }, created.id);
    expect(kept.imagePath).toBe(firstPath);

    const replaced = await saveWord({ ...draft, image: png('second') }, created.id);
    expect(replaced.imagePath).not.toBe(firstPath);
    expect(await listImages(me)).not.toContain(firstPath);
    expect(await listImages(me)).toContain(replaced.imagePath);

    const removed = await saveWord({ ...draft, image: null }, created.id);
    expect(removed.imagePath).toBeUndefined();
    expect(await listImages(me)).not.toContain(replaced.imagePath);
  });
});

describe('deleteWord', () => {
  it('removes the word and its picture', async () => {
    const word = await saveWord({ ...draft, image: png('cat') });
    await deleteWord(word.id);
    expect(await fetchWord(me, word.id)).toBeNull();
    expect(await listImages(me)).not.toContain(word.imagePath);
  });
});

describe('importWords', () => {
  it('adds words in the spreadsheet’s order, changes existing ones, and can be undone', async () => {
    const existing = await saveWord({ ...draft, word: '鱼', reading: 'yú', meaning: 'cá', tags: ['động vật'] });
    const before = (await fetchWords(me)).length;

    const receipt = await importWords({
      add: [
        { word: '一', reading: 'yī', meaning: 'một', sampleSentence: '', tags: ['số'] },
        { word: '二', reading: 'èr', meaning: 'hai', sampleSentence: '', tags: ['số'] },
        { word: '三', reading: 'sān', meaning: 'ba', sampleSentence: '', tags: [] },
      ],
      update: [{ previous: existing, meaning: 'con cá', sampleSentence: '', tags: ['động vật', 'HSK 1'] }],
    });

    const words = await fetchWords(me);
    expect(words).toHaveLength(before + 3);
    // Newest first, so the first row of the spreadsheet tops the list.
    expect(words.slice(0, 3).map((w) => w.word)).toEqual(['一', '二', '三']);
    expect(receipt.addedIds).toHaveLength(3);
    expect(await fetchWord(me, existing.id)).toMatchObject({ meaning: 'con cá', tags: ['động vật', 'HSK 1'], createdAt: existing.createdAt });

    await undoImport(receipt);
    expect(await fetchWords(me)).toHaveLength(before);
    expect(await fetchWord(me, existing.id)).toEqual(existing);
  });

  it('undo also removes pictures added to imported words since', async () => {
    const { addedIds } = await importWords({ add: [{ word: '马', reading: 'mǎ', meaning: 'ngựa', sampleSentence: '', tags: [] }], update: [] });
    const withPicture = await saveWord({ word: '马', reading: 'mǎ', meaning: 'ngựa', sampleSentence: '', tags: [], image: png('horse') }, addedIds[0]);
    await undoImport({ addedIds, previous: [] });
    expect(await fetchWord(me, addedIds[0])).toBeNull();
    expect(await listImages(me)).not.toContain(withPicture.imagePath);
  });
});

describe('deleteWords', () => {
  it('deletes only the chosen words, and restoreWords brings them back exactly, picture included', async () => {
    const keep = await saveWord({ ...draft, word: '留' });
    const plain = await saveWord({ ...draft, word: '去' });
    const pictured = await saveWord({ ...draft, word: '图', image: png('kept for undo') });

    const { deleted, error } = await deleteWords([plain.id, pictured.id]);
    expect(error).toBeUndefined();
    expect(deleted.map((w) => w.id).sort()).toEqual([plain.id, pictured.id].sort());
    expect(await fetchWord(me, plain.id)).toBeNull();
    expect(await fetchWord(me, keep.id)).toEqual(keep);
    // The picture waits, in case of an undo.
    expect(await listImages(me)).toContain(pictured.imagePath);

    await restoreWords(deleted);
    expect(await fetchWord(me, plain.id)).toEqual(plain);
    const back = await fetchWord(me, pictured.id);
    expect(back).toEqual(pictured);
    expect(await (await loadImage(back!.imagePath!)).text()).toBe('kept for undo');
  });

  it('removes the pictures once the words can’t come back', async () => {
    const pictured = await saveWord({ ...draft, word: '画', image: png('gone') });
    const { deleted } = await deleteWords([pictured.id]);
    await removeWordImages(deleted);
    expect(await listImages(me)).not.toContain(pictured.imagePath);
  });

  it('handles more words than fit in one request, and ignores ids that aren’t there', async () => {
    const { addedIds } = await importWords({
      add: Array.from({ length: 230 }, (_, i) => ({ word: `字${i}`, reading: 'zì', meaning: `chữ ${i}`, sampleSentence: '', tags: [] })),
      update: [],
    });
    const before = (await fetchWords(me)).length;
    const { deleted, error } = await deleteWords([...addedIds, 'no-such-word']);
    expect(error).toBeUndefined();
    expect(deleted).toHaveLength(230);
    expect(await fetchWords(me)).toHaveLength(before - 230);
  });

  it('says how far it got if something goes wrong partway, so that part can still be undone', async () => {
    const { addedIds } = await importWords({
      add: Array.from({ length: 150 }, (_, i) => ({ word: `错${i}`, reading: 'cuò', meaning: `sai ${i}`, sampleSentence: '', tags: [] })),
      update: [],
    });
    // The second request fails.
    const from = supabase.from.bind(supabase);
    const failing = { error: { code: '23514', message: 'nope' }, data: null };
    const chain: Record<string, unknown> = {
      delete: () => chain,
      eq: () => chain,
      in: () => chain,
      select: () => Promise.resolve(failing),
    };
    const spy = vi.spyOn(supabase, 'from');
    spy.mockImplementationOnce(from as never).mockImplementationOnce((() => chain) as never);

    const { deleted, error } = await deleteWords(addedIds);
    spy.mockRestore();
    expect(error?.message).toBeTruthy();
    expect(deleted).toHaveLength(100);

    await restoreWords(deleted);
    expect((await fetchWords(me)).filter((w) => addedIds.includes(w.id))).toHaveLength(150);
    await deleteWords(addedIds);
  });
});

describe('backups', () => {
  it('restore merges the backup in and drops pictures nothing points at any more', async () => {
    const local = await saveWord({ ...draft, image: png('new picture') });
    const backup = parseBackup({
      app: 'cihui',
      version: 1,
      // The backup has an older version of the same word, with a different picture, plus a new word.
      words: [
        { ...draft, id: local.id, imageId: 'old-image', createdAt: 1, updatedAt: 1 },
        { id: 'dog', word: '狗', reading: 'gǒu', meaning: 'chó', tags: [], createdAt: 2, updatedAt: 2 },
      ],
      images: [{ id: 'old-image', type: 'image/png', data: btoa('old picture') }],
      practices: [],
    });

    await restoreBackup(backup);

    expect((await fetchWord(me, local.id))?.imagePath).toBe(`${me}/old-image`);
    expect(await fetchWord(me, 'dog')).toMatchObject({ word: '狗' });
    expect(await listImages(me)).not.toContain(local.imagePath);
    expect(await (await loadImage(`${me}/old-image`)).text()).toBe('old picture');
  });

  it('round-trips everything, pictures included, into another account', async () => {
    await addPractice({
      startedAt: Date.now(),
      endedAt: Date.now(),
      timeLimitSec: 60,
      spokenSec: 42,
      endedEarly: true,
      notes: 'Kể về 猫',
      words: [{ id: 'dog', word: '狗', reading: 'gǒu', meaning: 'chó', used: true }],
    });
    const words = await fetchWords(me);
    const practices = await fetchPractices(me);
    const file = await readBackup(await createBackup());
    expect(file.words).toHaveLength(words.length);
    expect(file.images).toHaveLength(words.filter((w) => w.imagePath).length);

    const other = await signUpFresh();
    await restoreBackup(file);
    const restored = await fetchWords(other);
    expect(restored.map((w) => w.id).sort()).toEqual(words.map((w) => w.id).sort());
    const withPicture = restored.find((w) => w.imagePath)!;
    expect(withPicture.imagePath!.startsWith(`${other}/`)).toBe(true);
    expect((await loadImage(withPicture.imagePath!)).size).toBeGreaterThan(0);
    expect(await fetchPractices(other)).toEqual(practices);
  });
});

describe('assignments given to classes', () => {
  // The secret key is only here because vitest.db.config.ts passes .env.local in; never in the site.
  const env = import.meta.env as unknown as Record<string, string>;
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const assignment = (extra: Partial<AssignmentDraft>): AssignmentDraft => ({
    title: 'Kể về con mèo',
    instructions: '',
    words: [{ id: 'w1', word: '猫', reading: 'māo', meaning: 'mèo' }],
    wordCount: 1,
    timeLimitSec: 60,
    dueOn: null,
    studentIds: [],
    classIds: [],
    ...extra,
  });
  const find = async (id: string) => (await fetchAssignments()).find((a) => a.id === id)!;
  let an: string;
  let binh: string;

  /** A student account, made without signing in to it. */
  async function student(name: string): Promise<string> {
    const email = `${name}-${Math.random().toString(36).slice(2, 10)}@example.com`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: 'mat-khau-1',
      email_confirm: true,
      user_metadata: { display_name: name },
    });
    if (error) throw error;
    return data.user.id;
  }

  beforeAll(async () => {
    // Signed in as a new teacher from here on.
    const teacher = await signUpFresh();
    const { error } = await admin.from('profiles').update({ role: 'teacher' }).eq('id', teacher);
    if (error) throw error;
    [an, binh] = await Promise.all([student('an'), student('binh')]);
  });

  it('gives an assignment to whoever is in its classes, as that changes', async () => {
    const classId = await createClass({ name: 'HSK 1', description: '' }, [an]);
    const id = await saveAssignment(assignment({ studentIds: [binh], classIds: [classId] }));

    let saved = await find(id);
    expect(saved.classIds).toEqual([classId]);
    expect(saved.directStudentIds).toEqual([binh]);
    expect(saved.studentIds.sort()).toEqual([an, binh].sort());

    await removeClassMember(classId, an);
    expect((await find(id)).studentIds).toEqual([binh]);

    // In the class and given it directly: listed once.
    await addClassMembers(classId, [an, binh]);
    await addClassMembers(classId, [an]);
    saved = await find(id);
    expect(saved.studentIds.sort()).toEqual([an, binh].sort());
  });

  it('changes which classes and students an assignment is given to', async () => {
    const first = await createClass({ name: 'Lớp A', description: '' }, [an]);
    const second = await createClass({ name: 'Lớp B', description: '' }, [binh]);
    const id = await saveAssignment(assignment({ studentIds: [an], classIds: [first] }));

    await saveAssignment(assignment({ studentIds: [], classIds: [second] }), id);
    const saved = await find(id);
    expect(saved.classIds).toEqual([second]);
    expect(saved.directStudentIds).toEqual([]);
    expect(saved.studentIds).toEqual([binh]);
  });

  it('keeps classes with their students, renamed, archived and deleted', async () => {
    const id = await createClass({ name: 'Lớp hè', description: 'Thứ Bảy' }, [an, binh]);
    await updateClass(id, { name: 'Lớp hè 2026', description: '' });
    await setClassArchived(id, true);
    const archived = (await fetchClasses()).find((c) => c.id === id)!;
    expect(archived).toMatchObject({ name: 'Lớp hè 2026', description: '' });
    expect(archived.archivedAt).toBeGreaterThan(0);
    expect(archived.studentIds.sort()).toEqual([an, binh].sort());

    await setClassArchived(id, false);
    expect((await fetchClasses()).find((c) => c.id === id)?.archivedAt).toBeNull();
    await deleteClass(id);
    expect((await fetchClasses()).find((c) => c.id === id)).toBeUndefined();
  });
});
