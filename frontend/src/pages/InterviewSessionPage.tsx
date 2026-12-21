import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getInterviewErrorMessage, parseInterviewError } from '../api/errors';
import { deleteInterview, finishInterview } from '../api/interviews';
import { ConfirmButton } from '../components/ConfirmButton';
import { InterviewFeedbackReport } from '../components/interview/InterviewFeedbackReport';
import { InterviewQuestionRunner } from '../components/interview/InterviewQuestionRunner';
import { useInterviewPolling } from '../hooks/useInterviewPolling';
import { getRoundTypeLabel } from '../types/interview';
import type { InterviewQuestion } from '../types/interview';

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function InterviewSessionPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    session,
    setSession,
    isLoading,
    error,
    pollWarning,
    hasTimedOut,
    isChecking,
    checkAgain,
    resumePolling,
    stopPolling,
  } = useInterviewPolling(id);

  const [actionError, setActionError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRetryingEval, setIsRetryingEval] = useState(false);

  const handleDelete = async () => {
    if (!session) return;
    stopPolling();
    setIsDeleting(true);
    setActionError('');
    try {
      await deleteInterview(session.id);
      navigate('/interviews', { replace: true });
    } catch (err) {
      const parsed = parseInterviewError(err, 'session');
      setActionError(parsed.message);
      setIsDeleting(false);
    }
  };

  const handleQuestionUpdated = (updated: InterviewQuestion) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        questions: prev.questions.map((q) => (q.order === updated.order ? updated : q)),
      };
    });
  };

  const handleFinished = () => {
    setSession((prev) => {
      if (!prev) return prev;
      return { ...prev, status: 'evaluating', error_code: '' };
    });
    resumePolling();
  };

  const handleRetryEvaluation = async () => {
    if (!session || isRetryingEval) return;
    setActionError('');
    setIsRetryingEval(true);
    try {
      await finishInterview(session.id);
      setSession((prev) => {
        if (!prev) return prev;
        return { ...prev, status: 'evaluating', error_code: '' };
      });
      resumePolling();
    } catch (err) {
      const parsed = parseInterviewError(err, 'finish');
      setActionError(parsed.message);
    } finally {
      setIsRetryingEval(false);
    }
  };

  if (isLoading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <span>Loading interview session...</span>
        </div>
      </main>
    );
  }

  if (error || !session) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
        >
          {error || 'Interview not found.'}
        </div>
        <Link
          to="/interviews"
          className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          Back to Interviews
        </Link>
      </main>
    );
  }

  const canRetryEvaluation =
    session.status === 'failed' &&
    session.questions.length > 0 &&
    session.questions.some((q) => !q.skipped && q.answer_text.trim().length > 0);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Link
            to="/interviews"
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
          >
            &larr; Back to Interviews
          </Link>
          <h1 className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {getRoundTypeLabel(session.round_type)}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="truncate">{session.resume_filename}</span>
            <span>&middot;</span>
            <span>{formatDate(session.created_at)}</span>
            {session.model_name && (
              <>
                <span>&middot;</span>
                <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                  {session.model_name}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-2 sm:items-center">
          <Link
            to="/interviews/new"
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            New Interview
          </Link>
          <ConfirmButton label="Delete" isBusy={isDeleting} onConfirm={handleDelete} />
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      {(session.status === 'generating' || session.status === 'evaluating') && (
        <section className="mt-8 rounded-2xl border border-indigo-200 bg-white p-8 shadow-xs">
          <div className="flex flex-col items-center text-center">
            <span className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
            <span className="mt-4 inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-xs font-medium text-indigo-700">
              {session.status === 'evaluating' ? 'Evaluating' : 'Generating'}
            </span>
            <h2 className="mt-3 text-lg font-semibold text-slate-900">
              {hasTimedOut
                ? 'This is taking longer than expected.'
                : session.status === 'evaluating'
                  ? 'Evaluating your answers... this can take up to a minute.'
                  : 'Preparing your interview questions...'}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-600">
              {hasTimedOut
                ? 'You can check again below or return to your Interviews page later.'
                : 'This page will update automatically.'}
            </p>

            {pollWarning && (
              <div
                role="alert"
                className="mt-5 w-full max-w-md rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
              >
                {pollWarning}
              </div>
            )}

            {(hasTimedOut || pollWarning) && (
              <button
                type="button"
                disabled={isChecking}
                onClick={checkAgain}
                className="mt-5 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isChecking ? 'Checking...' : 'Check again'}
              </button>
            )}
          </div>
        </section>
      )}

      {session.status === 'in_progress' && (
        <InterviewQuestionRunner
          session={session}
          onQuestionUpdated={handleQuestionUpdated}
          onConflictRefresh={checkAgain}
          onFinished={handleFinished}
        />
      )}

      {session.status === 'completed' && <InterviewFeedbackReport session={session} />}

      {session.status === 'failed' && (
        <section className="mt-8 rounded-2xl border border-red-200 bg-white p-8 shadow-xs">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                Failed
              </span>
              <h2 className="mt-2 text-lg font-semibold text-slate-900">
                Interview could not be completed
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {getInterviewErrorMessage(session.error_code)}
              </p>
            </div>
            {canRetryEvaluation ? (
              <button
                type="button"
                disabled={isRetryingEval}
                onClick={() => void handleRetryEvaluation()}
                className="inline-flex shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isRetryingEval ? 'Submitting...' : 'Retry evaluation'}
              </button>
            ) : (
              <Link
                to="/interviews/new"
                className="inline-flex shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
              >
                Start a new interview
              </Link>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
