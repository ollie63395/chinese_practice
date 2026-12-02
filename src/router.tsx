import { createHashRouter } from 'react-router';
import { Layout } from './components/Layout';
import { AccountPage } from './pages/AccountPage';
import { AssignmentFormPage } from './pages/AssignmentFormPage';
import { AssignmentPage } from './pages/AssignmentPage';
import { AssignmentsPage } from './pages/AssignmentsPage';
import { BackupPage } from './pages/BackupPage';
import { ClassesPage } from './pages/ClassesPage';
import { ClassPage } from './pages/ClassPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { NotFoundPage, RouteErrorPage } from './pages/ErrorPages';
import { FlashcardsReviewPage } from './pages/FlashcardsReviewPage';
import { FlashcardsSetupPage } from './pages/FlashcardsSetupPage';
import { HistoryDetailPage } from './pages/HistoryDetailPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { SpeakingPage } from './pages/speaking/SpeakingPage';
import { StudentPage } from './pages/StudentPage';
import { StudentsPage } from './pages/StudentsPage';
import { StudentWordPage } from './pages/StudentWordPage';
import { WordFormPage } from './pages/WordFormPage';
import { WordImportPage } from './pages/WordImportPage';
import { WordsPage } from './pages/WordsPage';

// Hash URLs (#/words) work on any static host without server rewrite rules.
// A function, so the router only reads the URL once an emailed link has been dealt with.
export function createAppRouter() {
  return createHashRouter([
    {
      path: '/',
      element: <Layout />,
      errorElement: <RouteErrorPage />,
      children: [
        { index: true, element: <HomePage /> },
        { path: 'words', element: <WordsPage /> },
        { path: 'words/new', element: <WordFormPage /> },
        { path: 'words/import', element: <WordImportPage /> },
        { path: 'words/:id', element: <WordFormPage /> },
        { path: 'flashcards', element: <FlashcardsSetupPage /> },
        { path: 'flashcards/review', element: <FlashcardsReviewPage /> },
        { path: 'speaking', element: <SpeakingPage /> },
        { path: 'history', element: <HistoryPage /> },
        { path: 'history/:id', element: <HistoryDetailPage /> },
        { path: 'assignments', element: <AssignmentsPage /> },
        { path: 'assignments/new', element: <AssignmentFormPage /> },
        { path: 'assignments/:id', element: <AssignmentPage /> },
        { path: 'assignments/:id/edit', element: <AssignmentFormPage /> },
        { path: 'students', element: <StudentsPage /> },
        { path: 'students/:studentId', element: <StudentPage /> },
        { path: 'students/:studentId/history/:id', element: <HistoryDetailPage /> },
        { path: 'students/:studentId/words/:id', element: <StudentWordPage /> },
        { path: 'classes', element: <ClassesPage /> },
        { path: 'classes/:id', element: <ClassPage /> },
        { path: 'feedback', element: <FeedbackPage /> },
        { path: 'account', element: <AccountPage /> },
        { path: 'backup', element: <BackupPage /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ]);
}
