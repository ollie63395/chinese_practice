import { Check, FilePenLine, FileSpreadsheet, Plus, SearchX, Send, Trash2, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useConfirm, useToast } from '../components/feedback';
import { DurationInput, MIN_SPEECH_SECONDS, NumberStepper } from '../components/NumberInputs';
import { checkboxClass, checkRowClass, ClassChecklist, StudentChecklist } from '../components/StudentChecklist';
import { TagPicker } from '../components/TagPicker';
import {
  buttonClass,
  EmptyState,
  ErrorNotice,
  Field,
  inputClass,
  MixedText,
  PageHeader,
  PageLoader,
  SearchInput,
  Segmented,
  selectClass,
} from '../components/ui';
import { saveAssignment } from '../db/assignments';
import { useAccount } from '../db/auth';
import { useAccountSummaries, useAssignments, useClasses, useTagCounts, useWordOwners, useWords } from '../db/hooks';
import type { AccountSummary, Assignment, SchoolClass, Word } from '../db/types';
import { loginLabel } from '../lib/accounts';
import {
  blankFields,
  clearDraft,
  fitDraft,
  readDraft,
  savedLabel,
  useKeepDraft,
  type AssignmentFormDraft,
  type AssignmentFormFields,
} from '../lib/assignmentDraft';
import { assignmentWords, likeliestBank } from '../lib/assignments';
import { activeClasses, recipientsOf } from '../lib/classes';
import { cn } from '../lib/cn';
import { useDocumentTitle } from '../lib/hooks';
import { matchesSearch } from '../lib/search';
import { wordsWithAnyTag } from '../lib/tags';
import { NotFoundPage } from './ErrorPages';
import { SetupRow } from './speaking/SetupStep';

/** Teachers only: giving out a new assignment, or changing one of theirs. */
export function AssignmentFormPage() {
  const { isTeacher } = useAccount();
  const { id } = useParams();
  if (!isTeacher) return <NotFoundPage />;
  return id ? <EditAssignment key={id} id={id} /> : <NewAssignment />;
}

/**
 * A new assignment carries on from the draft the teacher left, if there is one. Coming from a
 * class's page (`?class=`), that class is already ticked.
 */
function NewAssignment() {
  const me = useAccount().id;
  const accounts = useAccountSummaries();
  const classes = useClasses();
  const confirm = useConfirm();
  const [params] = useSearchParams();
  // Read once: from then on the form keeps it up to date itself.
  const [draft, setDraft] = useState(() => readDraft(me));
  if (!accounts || !classes) return <PageLoader />;

  const discard = async () => {
    const ok = await confirm({
      title: 'Bỏ bản nháp này?',
      message: 'Những gì bạn đã điền cho bài tập này sẽ bị xóa, và bạn soạn lại từ đầu.',
      confirmLabel: 'Bỏ bản nháp',
      cancelLabel: 'Giữ lại',
      danger: true,
    });
    if (!ok) return;
    clearDraft(me);
    setDraft(null);
  };

  const students = studentsOf(accounts).map((s) => s.id);
  const inUse = activeClasses(classes).map((c) => c.id);
  const preset = params.get('class');
  const presetClassIds = preset && inUse.includes(preset) ? [preset] : [];
  // The key starts a blank form once the draft is thrown away.
  return draft ? (
    <AssignmentForm
      key="draft"
      draft={fitDraft(draft, me, students, inUse)}
      presetClassIds={presetClassIds}
      onDiscard={() => void discard()}
    />
  ) : (
    <AssignmentForm key="blank" presetClassIds={presetClassIds} />
  );
}

function EditAssignment({ id }: { id: string }) {
  const me = useAccount().id;
  const assignments = useAssignments();
  const accounts = useAccountSummaries();
  const assignment = assignments?.find((a) => a.id === id && a.teacherId === me);
  const owners = useWordOwners(assignment?.words);
  if (!assignments) return <PageLoader />;
  if (!assignment) {
    return (
      <EmptyState
        icon={<SearchX />}
        title="Không tìm thấy bài tập này"
        action={
          <Link to="/assignments" className={buttonClass('secondary')}>
            Quay lại danh sách bài tập
          </Link>
        }
      >
        Có thể bài tập đã bị xóa, hoặc do giáo viên khác giao.
      </EmptyState>
    );
  }
  if (!accounts || !owners) return <PageLoader />;
  // Open on the bank the words were picked from, as far as can be told.
  const banks = [me, ...studentsOf(accounts).map((s) => s.id)];
  return <AssignmentForm existing={assignment} startBank={likeliestBank(owners, banks) ?? me} />;
}

type Source = AssignmentFormFields['source'];

const NO_WORDS: Word[] = [];

const studentsOf = (accounts: AccountSummary[]) => accounts.filter((a) => a.role === 'student');

interface AssignmentFormProps {
  existing?: Assignment;
  /** For a new assignment: the draft to carry on with. */
  draft?: AssignmentFormDraft;
  /** Throws the draft away. */
  onDiscard?: () => void;
  /** Whose word bank the words are picked from at first, if not the draft's or the teacher's own. */
  startBank?: string;
  /** For a new assignment: classes to tick from the start, on top of the draft's. */
  presetClassIds?: string[];
}

function AssignmentForm({ existing, draft, onDiscard, startBank, presetClassIds }: AssignmentFormProps) {
  useDocumentTitle(existing ? 'Sửa bài tập' : 'Giao bài mới');
  const me = useAccount().id;
  const bank = startBank ?? draft?.bank ?? me;
  // Waited for here, so the form opens with its words in place.
  const words = useWords(bank);
  const accounts = useAccountSummaries();
  const classes = useClasses();
  if (!words || !accounts || !classes) return <PageLoader />;
  return (
    <AssignmentFields
      existing={existing}
      draft={draft}
      onDiscard={onDiscard}
      startBank={bank}
      presetClassIds={presetClassIds}
      accounts={accounts}
      classes={classes}
    />
  );
}

interface AssignmentFieldsProps extends Omit<AssignmentFormProps, 'startBank'> {
  /** Whose word bank the words are picked from at first. */
  startBank: string;
  accounts: AccountSummary[];
  classes: SchoolClass[];
}

/** What the form starts with: the draft, the assignment being changed, or nothing yet. */
function startingFields({ existing, draft, startBank, presetClassIds = [] }: AssignmentFieldsProps): AssignmentFormFields {
  if (draft) return { ...draft, classIds: [...new Set([...draft.classIds, ...presetClassIds])] };
  if (!existing) return { ...blankFields(startBank), classIds: presetClassIds };
  return {
    title: existing.title,
    instructions: existing.instructions,
    bank: startBank,
    // An assignment being changed starts from the words it was given, picked one by one.
    source: 'pick',
    tags: [],
    picked: existing.words.map((w) => w.id),
    count: existing.wordCount,
    timeLimitSec: existing.timeLimitSec,
    dueOn: existing.dueOn ?? '',
    studentIds: existing.directStudentIds,
    classIds: existing.classIds,
  };
}

function AssignmentFields(props: AssignmentFieldsProps) {
  const { existing, draft, onDiscard, accounts, classes } = props;
  const me = useAccount().id;
  const navigate = useNavigate();
  const toast = useToast();
  const [start] = useState(() => startingFields(props));
  // Teachers can read everyone's words, so they can give out a student's own words to practise.
  const [bank, setBank] = useState(start.bank);
  const bankWords = useWords(bank);
  const words = bankWords ?? NO_WORDS;
  const tagCounts = useTagCounts(bankWords);
  const [title, setTitle] = useState(start.title);
  const [instructions, setInstructions] = useState(start.instructions);
  const [source, setSource] = useState<Source>(start.source);
  const [tags, setTags] = useState(start.tags);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(start.picked));
  const [count, setCount] = useState(start.count);
  const [timeLimitSec, setTimeLimitSec] = useState(start.timeLimitSec);
  const [dueOn, setDueOn] = useState(start.dueOn);
  const [studentIds, setStudentIds] = useState<ReadonlySet<string>>(() => new Set(start.studentIds));
  const [classIds, setClassIds] = useState<ReadonlySet<string>>(() => new Set(start.classIds));
  // Classes in use, plus any put away since this assignment was given to them, so they can be unticked.
  const [classChoices] = useState(() => classes.filter((c) => c.archivedAt === null || start.classIds.includes(c.id)));
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Until it's given out, a new assignment is kept as a draft as it's filled in.
  useKeepDraft(existing ? null : me, {
    title,
    instructions,
    bank,
    source,
    tags,
    picked: [...picked],
    count,
    timeLimitSec,
    dueOn,
    studentIds: [...studentIds],
    classIds: [...classIds],
  });

  // Words already given out stay pickable even if they aren't in the bank shown: deleted since,
  // or picked from another bank.
  const choices = useMemo(() => {
    const inBank = new Set(words.map((w) => w.id));
    return [...words, ...(existing ? assignmentWords(existing).filter((w) => !inBank.has(w.id)) : [])];
  }, [words, existing]);
  // Chosen tags and words are kept on switching banks, but only count in a bank that has them.
  const mode = source === 'tags' && tagCounts.length === 0 ? 'all' : source;
  const pool =
    mode === 'all' ? words : mode === 'tags' ? wordsWithAnyTag(words, tags) : choices.filter((w) => picked.has(w.id));
  const max = Math.max(1, pool.length);
  const wordCount = Math.min(count, max);
  const students = studentsOf(accounts);
  const myWordCount = accounts.find((a) => a.id === me)?.wordCount;
  const chosenClasses = classChoices.filter((c) => classIds.has(c.id));
  // Students in a ticked class get the assignment anyway: show them ticked, and why.
  const covered = new Map<string, string>();
  for (const c of chosenClasses) {
    for (const student of c.studentIds) if (!covered.has(student)) covered.set(student, `qua lớp ${c.name}`);
  }
  const inClasses = recipientsOf([], classIds, chosenClasses).size;
  const recipients = recipientsOf(studentIds, classIds, chosenClasses).size;
  const extra = recipients - inClasses;
  const givenTo =
    classIds.size === 0
      ? `Đã chọn ${studentIds.size} học viên.`
      : `${classIds.size} lớp (${inClasses} học viên)${extra > 0 ? ` và ${extra} học viên khác` : ''}.`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const issue = !title.trim()
      ? 'Hãy đặt tên cho bài tập.'
      : pool.length === 0
        ? 'Hãy chọn ít nhất một từ.'
        : timeLimitSec < MIN_SPEECH_SECONDS
          ? `Hãy đặt thời gian nói ít nhất ${MIN_SPEECH_SECONDS} giây.`
          : studentIds.size === 0 && classIds.size === 0
            ? 'Hãy chọn ít nhất một lớp hoặc học viên.'
            : null;
    setProblem(issue);
    if (issue) return;

    setSaving(true);
    try {
      const id = await saveAssignment(
        {
          title: title.trim(),
          instructions: instructions.trim(),
          words: pool,
          wordCount,
          timeLimitSec,
          dueOn: dueOn || null,
          // Those in a ticked class have it through the class, so they stop having it if they leave.
          studentIds: [...studentIds].filter((id) => !covered.has(id)),
          classIds: [...classIds],
        },
        existing?.id,
      );
      if (!existing) clearDraft(me);
      toast(
        existing
          ? 'Đã lưu bài tập'
          : recipients > 0
            ? `Đã giao bài cho ${recipients} học viên`
            : `Đã giao bài cho ${chosenClasses.map((c) => c.name).join(', ')}`,
      );
      void navigate(`/assignments/${id}`, { replace: Boolean(existing) });
    } catch (err) {
      setProblem(err instanceof Error ? `Không lưu được: ${err.message}` : 'Không lưu được bài tập.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        back={existing ? { to: `/assignments/${existing.id}`, label: existing.title } : { to: '/assignments', label: 'Bài tập' }}
        zh="作业"
        title={existing ? 'Sửa bài tập' : 'Giao bài mới'}
        description={
          existing
            ? 'Thay đổi chỉ áp dụng cho các lần luyện sau. Những lần học viên đã làm vẫn được tính theo bài lúc đó.'
            : 'Học viên bốc ngẫu nhiên vài từ trong kho từ bạn chọn, chuẩn bị, rồi nói trong thời gian giới hạn.'
        }
      />
      <form noValidate onSubmit={(event) => void submit(event)} className="max-w-2xl space-y-4">
        {draft && onDiscard && <DraftNotice draft={draft} onDiscard={onDiscard} />}
        <SetupRow step={1} title="Tên bài" htmlFor="assignment-title">
          <input
            id="assignment-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            placeholder="Ví dụ: Kể về trường học của em"
            className={inputClass}
          />
          <div className="space-y-1.5">
            <label htmlFor="assignment-instructions" className="text-sm font-semibold">
              Đề bài <span className="font-normal text-faint">không bắt buộc</span>
            </label>
            <textarea
              id="assignment-instructions"
              rows={3}
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
              maxLength={5000}
              placeholder="Học viên nên nói về điều gì, dùng mẫu câu nào…"
              className={cn(inputClass, 'resize-y')}
            />
          </div>
        </SetupRow>

        <SetupRow step={2} title="Kho từ" description={`Học viên bốc từ trong số ${pool.length} từ.`}>
          {students.length > 0 && (
            <Field
              label="Lấy từ kho từ vựng của"
              htmlFor="assignment-bank"
              hint="Chọn một học viên để giao những từ có trong vốn từ của học viên đó."
            >
              <select
                id="assignment-bank"
                value={bank}
                onChange={(event) => setBank(event.target.value)}
                className={cn(selectClass, 'w-full')}
              >
                <option value={me}>{myWordCount === undefined ? 'Bạn' : `Bạn · ${myWordCount} từ`}</option>
                <optgroup label="Học viên">
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {`${student.displayName} · ${loginLabel(student)} · ${student.wordCount} từ`}
                    </option>
                  ))}
                </optgroup>
              </select>
            </Field>
          )}
          {!bankWords ? (
            <p role="status" className="animate-fade-in-late text-sm text-faint">
              Đang tải…
            </p>
          ) : choices.length === 0 ? (
            <EmptyBank owner={bank === me ? null : accounts.find((a) => a.id === bank)} canSwitch={students.length > 0} />
          ) : (
            <>
              <Segmented
                label="Lấy từ"
                value={mode}
                onChange={setSource}
                options={[
                  { value: 'all', label: 'Tất cả' },
                  ...(tagCounts.length > 0 ? [{ value: 'tags' as const, label: 'Theo nhãn' }] : []),
                  { value: 'pick', label: 'Tự chọn' },
                ]}
              />
              {mode === 'tags' && (
                <div className="space-y-2">
                  <TagPicker tags={tagCounts} selected={tags} onChange={setTags} />
                  {!tagCounts.some(({ tag }) => tags.includes(tag)) && (
                    <p className="text-sm text-muted">Hãy chọn ít nhất một nhãn.</p>
                  )}
                </div>
              )}
              {mode === 'pick' && <WordChecklist words={choices} picked={picked} onChange={setPicked} />}
            </>
          )}
        </SetupRow>

        <SetupRow step={3} title="Bốc bao nhiêu từ mỗi lần?" htmlFor="assignment-count">
          <NumberStepper id="assignment-count" label="số từ" value={wordCount} min={1} max={max} onChange={setCount} />
        </SetupRow>

        <SetupRow step={4} title="Thời gian nói" description="Học viên hoàn thành bài khi nói đủ thời gian này.">
          <DurationInput idPrefix="assignment-time" seconds={timeLimitSec} onChange={setTimeLimitSec} />
        </SetupRow>

        <SetupRow step={5} title="Hạn nộp" htmlFor="assignment-due" description="Không bắt buộc. Học viên vẫn làm được sau hạn, nhưng sẽ hiện là quá hạn.">
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="assignment-due"
              type="date"
              value={dueOn}
              onChange={(event) => setDueOn(event.target.value)}
              className={cn(inputClass, 'w-auto')}
            />
            {dueOn && (
              <button type="button" onClick={() => setDueOn('')} className={buttonClass('ghost', 'sm')}>
                <X /> Bỏ hạn
              </button>
            )}
          </div>
        </SetupRow>

        <SetupRow step={6} title="Giao cho" description={givenTo}>
          {classChoices.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Lớp</h3>
              <ClassChecklist classes={classChoices} selected={classIds} onChange={setClassIds} />
              <p className="text-xs text-muted">Học viên vào lớp sau cũng nhận được bài; học viên rời lớp sẽ không còn thấy bài.</p>
            </div>
          )}
          <div className="space-y-2">
            {classChoices.length > 0 && <h3 className="text-sm font-semibold">Học viên khác</h3>}
            {students.length === 0 ? (
              <p className="text-sm text-muted">Chưa có học viên nào. Khi học viên tạo tài khoản, họ sẽ hiện ở đây.</p>
            ) : (
              <StudentChecklist students={students} selected={studentIds} onChange={setStudentIds} covered={covered} />
            )}
          </div>
        </SetupRow>

        {problem && <ErrorNotice>{problem}</ErrorNotice>}
        <button type="submit" disabled={saving} className={buttonClass('primary', 'lg', 'w-full sm:w-auto')}>
          {existing ? <Check /> : <Send />} {existing ? 'Lưu thay đổi' : 'Giao bài'}
        </button>
        {!existing && (
          <p className="text-xs text-faint">
            Bài chưa giao được tự lưu làm bản nháp trên trình duyệt này, nên bạn có thể rời trang rồi quay lại soạn tiếp.
          </p>
        )}
      </form>
    </>
  );
}

/** Says the form opened on a draft, with a way to start over instead. */
function DraftNotice({ draft, onDiscard }: { draft: AssignmentFormDraft; onDiscard: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm text-ink">
      <FilePenLine className="size-4 shrink-0 text-accent-ink" aria-hidden />
      <p className="min-w-0 flex-1">Bạn đang soạn tiếp bản nháp {savedLabel(draft)}.</p>
      <button type="button" onClick={onDiscard} className={buttonClass('secondary', 'sm')}>
        <Trash2 /> Bỏ bản nháp
      </button>
    </div>
  );
}

interface EmptyBankProps {
  /** Whose bank it is: `null` for the teacher's own, `undefined` for an account no longer there. */
  owner: AccountSummary | null | undefined;
  /** There are students' banks to choose instead. */
  canSwitch: boolean;
}

function EmptyBank({ owner, canSwitch }: EmptyBankProps) {
  if (owner !== null) {
    return <p className="text-sm text-muted">{owner?.displayName ?? 'Tài khoản này'} chưa thêm từ nào vào kho từ vựng.</p>;
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Kho từ của bạn chưa có từ nào. Hãy thêm vài từ{canSwitch && ', hoặc lấy từ kho của một học viên'}.
      </p>
      <div className="flex flex-wrap gap-2">
        <Link to="/words/new" className={buttonClass('secondary', 'sm')}>
          <Plus /> Thêm từ
        </Link>
        <Link to="/words/import" className={buttonClass('secondary', 'sm')}>
          <FileSpreadsheet /> Nhập từ bảng tính
        </Link>
      </div>
    </div>
  );
}

interface WordChecklistProps {
  words: Word[];
  picked: ReadonlySet<string>;
  onChange: (picked: ReadonlySet<string>) => void;
}

function WordChecklist({ words, picked, onChange }: WordChecklistProps) {
  const [query, setQuery] = useState('');
  const matches = words.filter((w) => matchesSearch(w, query));
  const allPicked = matches.length > 0 && matches.every((w) => picked.has(w.id));
  // Words picked in another bank are remembered but don't count here.
  const pickedHere = words.filter((w) => picked.has(w.id)).length;
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  };
  const toggleMatches = () => {
    const next = new Set(picked);
    for (const w of matches) {
      if (allPicked) next.delete(w.id);
      else next.add(w.id);
    }
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={query} onChange={setQuery} label="Tìm từ" placeholder="Chữ Hán, pinyin, nghĩa hoặc nhãn" />
        <button type="button" onClick={toggleMatches} disabled={matches.length === 0} className={buttonClass('secondary', 'sm')}>
          {allPicked ? 'Bỏ chọn' : 'Chọn'} {query.trim() ? `${matches.length} từ phù hợp` : 'tất cả'}
        </button>
      </div>
      <p className="text-sm text-muted">Đã chọn {pickedHere} từ.</p>
      <ul aria-label="Các từ" className="max-h-80 overflow-y-auto rounded-xl border border-line p-1">
        {matches.map((word) => (
          <li key={word.id}>
            <label className={checkRowClass}>
              <input type="checkbox" checked={picked.has(word.id)} onChange={() => toggle(word.id)} className={checkboxClass} />
              <span lang="zh-Hans" className="font-zh text-lg font-semibold">
                {word.word}
              </span>
              {word.reading !== word.word && (
                <span lang="zh-Latn-pinyin" className="font-pinyin text-sm text-accent-ink">
                  {word.reading}
                </span>
              )}
              {/* The padding gives stacked marks on capitals (Ấ, Ổ) room inside the clipped box. */}
              <span className="min-w-0 flex-1 truncate py-1 text-sm text-muted">
                <MixedText>{word.meaning}</MixedText>
              </span>
            </label>
          </li>
        ))}
        {matches.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted">Không có từ nào phù hợp.</li>}
      </ul>
    </div>
  );
}
