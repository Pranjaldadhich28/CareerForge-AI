import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { parseInterviewError } from '../api/errors';
import { deleteInterview, listInterviews } from '../api/interviews';
import { ConfirmButton } from '../components/ConfirmButton';
import { getRoundTypeLabel } from '../types/interview';
import type { InterviewStatus, InterviewSummary } from '../types/interview';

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

function statusBadge(status: InterviewStatus): { label: string; classes: string } {
  switch (status) {
    case 'completed':
      return {
        label: 'Completed',
        classes: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      };
    case 'in_progress':
      return {
        label: 'In Progress',
        classes: 'border-blue-200 bg-blue-50 text-blue-700',
      };
    case 'failed':
      return {
        label: 'Failed',
        classes: 'border-red-200 bg-red-50 text-red-700',
      };
    case 'evaluating':
      return {
        label: 'Evaluating',
        classes: 'border-indigo-200 bg-indigo-50 text-indigo-700',
      };
    case 'generating':
    default:
      return {
        label: 'Generating',
        classes: 'border-indigo-200 bg-indigo-50 text-indigo-700',
      };
  }
}

function scoreBadgeClasses(score: number): string {
  if (score >= 75) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (score >= 50) {
    return 'border-indigo-200 bg-indigo-50 text-indigo-700';
  }
  return 'border-amber-200 bg-amber-50 text-amber-700';
}

export function InterviewHistoryPage() {
  const [interviews, setInterviews] = useState<InterviewSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    listInterviews()
      .then((data) => {
        if (active) setInterviews(data);
      })
      .catch((err) => {
        if (!active) return;
        const parsed = parseInterviewError(err, 'session');
        setError(parsed.message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setError('');
    try {
      const data = await listInterviews();
      setInterviews(data);
    } catch (err) {
      const parsed = parseInterviewError(err, 'session');
      setError(parsed.message);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    setError('');
    try {
      await deleteInterview(id);
      setInterviews((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      const parsed = parseInterviewError(err, 'session');
      setError(parsed.message);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-indigo-600">Interview Coach</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Mock Interviews
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Resume an in-progress interview or review past coaching feedback.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isLoading || isRefreshing}
            onClick={handleRefresh}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <Link
            to="/interviews/new"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            New Interview
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <section className="mt-8">
        {isLoading ? (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            <span>Loading your interviews...</span>
          </div>
        ) : interviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-base font-medium text-slate-900">No interviews yet.</p>
            <p className="mt-1.5 text-sm text-slate-600">
              Start a mock interview session to practice answering role-specific
              questions and get detailed feedback.
            </p>
            <Link
              to="/interviews/new"
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Start an Interview
            </Link>
          </div>
        ) : (
          <ul className="space-y-4">
            {interviews.map((item) => {
              const badge = statusBadge(item.status);
              const showScore =
                item.status === 'completed' && item.overall_score !== null;

              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <Link
                      to={`/interviews/${item.id}`}
                      className="min-w-0 flex-1 rounded focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-base font-semibold text-slate-900 hover:text-indigo-700">
                          {getRoundTypeLabel(item.round_type)}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                        {showScore ? (
                          <span
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${scoreBadgeClasses(
                              item.overall_score ?? 0,
                            )}`}
                          >
                            {item.overall_score}/100 est.
                          </span>
                        ) : (
                          <span className="shrink-0 text-xs font-medium text-slate-400">
                            &mdash;
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.question_count} questions &middot; Created{' '}
                        {formatDate(item.created_at)}
                      </p>
                    </Link>

                    <div className="flex items-start gap-2 sm:items-center">
                      <Link
                        to={`/interviews/${item.id}`}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        Open
                      </Link>
                      <ConfirmButton
                        label="Delete"
                        isBusy={deletingId === item.id}
                        onConfirm={() => handleDelete(item.id)}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
