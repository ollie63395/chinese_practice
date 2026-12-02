import { SearchX } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { FeedbackThread } from '../components/FeedbackThread';
import { ReviewStatus } from '../components/ReviewStatus';
import { buttonClass, EmptyState, hanziSizeClass, MixedText, PageHeader, PageLoader, panelClass, TagChip } from '../components/ui';
import { WordImage } from '../components/WordImage';
import { useAccount } from '../db/auth';
import { useFreshComments, useProfile, useReviews, useWordComments, useWords } from '../db/hooks';
import { cn } from '../lib/cn';
import { awaitingTeacher } from '../lib/feedback';
import { useDocumentTitle } from '../lib/hooks';
import { NotFoundPage } from './ErrorPages';

/** Teachers only: one of a student's words, read-only, with a comment thread to leave feedback. */
export function StudentWordPage() {
  const { isTeacher } = useAccount();
  const { studentId = '', id = '' } = useParams();
  return isTeacher ? <StudentWordView key={`${studentId}/${id}`} ownerId={studentId} id={id} /> : <NotFoundPage />;
}

function StudentWordView({ ownerId, id }: { ownerId: string; id: string }) {
  const me = useAccount().id;
  const words = useWords(ownerId);
  const word = words?.find((w) => w.id === id);
  const profile = useProfile(ownerId);
  const allComments = useWordComments(ownerId);
  const comments = allComments?.filter((c) => c.subjectId === id);
  const reviews = useReviews('word', ownerId);
  const review = reviews?.find((r) => r.subjectId === id);
  useDocumentTitle(word ? word.word : 'Từ vựng');
  // The teacher isn't the owner, so nothing is marked read here.
  const fresh = useFreshComments('word', null, comments, me);

  if (!words || !profile) return <PageLoader />;
  if (!word) {
    return (
      <EmptyState
        icon={<SearchX />}
        title="Không tìm thấy từ này"
        action={
          <Link to={`/students/${ownerId}`} className={buttonClass('secondary')}>
            Quay lại trang học viên
          </Link>
        }
      >
        Có thể từ này đã bị xóa.
      </EmptyState>
    );
  }

  return (
    <>
      <PageHeader
        back={{ to: `/students/${ownerId}`, label: profile.displayName }}
        zh="生词"
        title={<span lang="zh-Hans" className="font-zh">{word.word}</span>}
        description={`Từ trong kho của ${profile.displayName}.`}
      />

      <section className={cn(panelClass, 'flex gap-4 p-5')}>
        <WordImage path={word.imagePath} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
        <div className="min-w-0 flex-1">
          <p lang="zh-Hans" className={cn('font-zh leading-tight font-semibold break-words', hanziSizeClass(word.word, 'tile'))}>
            {word.word}
          </p>
          {word.reading !== word.word && (
            <p lang="zh-Latn-pinyin" className="font-pinyin text-accent-ink">
              {word.reading}
            </p>
          )}
          <p className="mt-1 text-muted">
            <MixedText>{word.meaning}</MixedText>
          </p>
          {word.sampleSentence && (
            <p lang="zh-Hans" className="mt-2 border-l-2 border-line pl-3 font-zh text-ink">
              {word.sampleSentence}
            </p>
          )}
          {word.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {word.tags.map((tag) => (
                <TagChip key={tag} tag={tag} />
              ))}
            </div>
          )}
        </div>
      </section>

      <FeedbackThread target={{ subject: 'word', ownerId, id }} comments={comments} quote={null} onQuoteChange={() => {}} fresh={fresh} />

      {comments && reviews && (
        <ReviewStatus
          subject="word"
          ownerId={ownerId}
          id={id}
          comments={comments}
          review={review}
          waiting={awaitingTeacher(ownerId, comments, review)}
        />
      )}
    </>
  );
}
