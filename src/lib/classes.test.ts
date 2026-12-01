import { describe, expect, it } from 'vitest';
import { activeClasses, classesOf, lostOnLeaving, recipientsOf, sortClasses } from './classes';

const hsk1 = { id: 'hsk1', name: 'HSK 1', archivedAt: null, studentIds: ['an', 'binh'] };
const hsk2 = { id: 'hsk2', name: 'HSK 2', archivedAt: null, studentIds: ['binh', 'chi'] };
const old = { id: 'old', name: 'Lớp hè 2025', archivedAt: 1, studentIds: ['an'] };

describe('sortClasses', () => {
  it('sorts by name, Vietnamese letters and numbers in their natural order', () => {
    const names = ['Lớp 10', 'Lớp 2', 'Đọc hiểu', 'Dịch'].map((name) => ({ name }));
    expect(sortClasses(names).map((c) => c.name)).toEqual(['Dịch', 'Đọc hiểu', 'Lớp 2', 'Lớp 10']);
  });
});

describe('activeClasses', () => {
  it('leaves out archived classes', () => {
    expect(activeClasses([hsk1, old, hsk2])).toEqual([hsk1, hsk2]);
  });
});

describe('classesOf', () => {
  it('finds every class a student is in', () => {
    expect(classesOf('binh', [hsk1, hsk2, old])).toEqual([hsk1, hsk2]);
    expect(classesOf('dung', [hsk1, hsk2, old])).toEqual([]);
  });
});

describe('recipientsOf', () => {
  it('adds the classes’ students to those picked one by one, once each', () => {
    expect([...recipientsOf(['dung', 'an'], ['hsk1', 'hsk2'], [hsk1, hsk2, old])].sort()).toEqual(['an', 'binh', 'chi', 'dung']);
  });

  it('counts archived classes, and ignores classes it doesn’t know', () => {
    expect([...recipientsOf([], ['old', 'gone'], [hsk1, old])]).toEqual(['an']);
  });
});

describe('lostOnLeaving', () => {
  const toHsk1 = { id: 'a1', classIds: ['hsk1'], directStudentIds: [] };
  const toBoth = { id: 'a2', classIds: ['hsk1', 'hsk2'], directStudentIds: [] };
  const toHsk1AndAn = { id: 'a3', classIds: ['hsk1'], directStudentIds: ['an'] };
  const toHsk2 = { id: 'a4', classIds: ['hsk2'], directStudentIds: [] };
  const all = [toHsk1, toBoth, toHsk1AndAn, toHsk2];

  it('is the class’s assignments the student has no other way', () => {
    expect(lostOnLeaving('an', 'hsk1', all, [hsk1, hsk2])).toEqual([toHsk1, toBoth]);
  });

  it('keeps what another class they’re in also has', () => {
    expect(lostOnLeaving('binh', 'hsk1', all, [hsk1, hsk2])).toEqual([toHsk1, toHsk1AndAn]);
  });
});
