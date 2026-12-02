export interface Word {
  id: string;
  /** The word in Chinese characters, e.g. 学校 */
  word: string;
  /** How it's read, in pinyin with tone marks, e.g. xuéxiào */
  reading: string;
  /** In Vietnamese, e.g. trường học */
  meaning: string;
  /** An optional Chinese sentence showing how the word is used; empty when not given. */
  sampleSentence: string;
  tags: string[];
  /** Where its picture is stored (`<owner id>/<picture id>`); a word has at most one picture. */
  imagePath?: string;
  createdAt: number;
  updatedAt: number;
}

/** A copy of a word as it was when practised, so history survives later edits or deletes. */
export interface PracticeWord {
  id: string;
  word: string;
  reading: string;
  meaning: string;
  /** Ticked off during the speech. */
  used: boolean;
}

export interface PracticeLog {
  id: string;
  /** When the speaking timer started. */
  startedAt: number;
  endedAt: number;
  timeLimitSec: number;
  /** Time actually spent speaking, excluding pauses. */
  spokenSec: number;
  endedEarly: boolean;
  words: PracticeWord[];
  notes: string;
  /** Set when the session was started from an assignment. */
  assignmentId?: string;
}

/** What a comment thread is attached to: a practice session, or a word in a bank. */
export type CommentSubject = 'practice' | 'word';

/** A comment under something a student learns with: a teacher's feedback, or the student's reply. */
export interface FeedbackComment {
  id: string;
  /** Whether it's on a practice session or a word. */
  subject: CommentSubject;
  /** Whose session or word it's on. */
  ownerId: string;
  /** The session's or word's id. */
  subjectId: string;
  /** Null once the account that wrote it is deleted. */
  authorId: string | null;
  /** As it was when the comment was written. */
  authorName: string;
  byTeacher: boolean;
  body: string;
  /** The line of the session's notes it's about, if any. (Words have none.) */
  quote: string | null;
  /** When the owner read it: null until then, and always for their own comments. */
  seenAt: number | null;
  createdAt: number;
}

/** A teacher marked a session or word as looked at, without commenting. */
export interface FeedbackReview {
  subject: CommentSubject;
  /** Whose session or word it's on. */
  ownerId: string;
  /** The session's or word's id. */
  subjectId: string;
  reviewedBy: string | null;
  reviewedAt: number;
}

/** A copy of a word from the teacher's or a student's bank, made when the assignment was saved. */
export type AssignmentWord = Pick<PracticeWord, 'id' | 'word' | 'reading' | 'meaning'>;

/** Speaking practice a teacher gives to some students. */
export interface Assignment {
  id: string;
  teacherId: string;
  title: string;
  /** A topic or what to talk about; may be empty. */
  instructions: string;
  /** The word bank each attempt draws from. */
  words: AssignmentWord[];
  /** How many words each attempt draws. */
  wordCount: number;
  timeLimitSec: number;
  /** To be done by the end of this day (YYYY-MM-DD), if set. */
  dueOn: string | null;
  /**
   * Everyone it's given to: the students picked one by one and whoever is in its classes now.
   * A student sees only themselves here.
   */
  studentIds: string[];
  /** The students it was given to one by one, whatever class they're in. */
  directStudentIds: string[];
  /** The classes it's given to. A student sees only their own classes here. */
  classIds: string[];
  createdAt: number;
}

/** A group of students that homework can be given to all at once. */
export interface SchoolClass {
  id: string;
  name: string;
  /** May be empty. */
  description: string;
  /** When it was put away (e.g. at the end of a term), or null while it's in use. */
  archivedAt: number | null;
  /** Who's in it. A student sees only themselves here. */
  studentIds: string[];
  createdAt: number;
}

/** A practice session started from an assignment: just what's needed to tell whether it counts. */
export interface AssignmentAttempt {
  /** The practice session's id. */
  id: string;
  ownerId: string;
  assignmentId: string;
  startedAt: number;
  endedAt: number;
  spokenSec: number;
  timeLimitSec: number;
}

export type Role = 'student' | 'teacher';

export interface Profile {
  id: string;
  displayName: string;
  /** Set for accounts that sign in with a username rather than an email address. */
  username: string | null;
  email: string | null;
  role: Role;
  createdAt: number;
}

/** An account with its totals, for the teacher's list of students. */
export interface AccountSummary extends Profile {
  wordCount: number;
  practiceCount: number;
  spokenSec: number;
  lastPracticeAt: number | null;
}
