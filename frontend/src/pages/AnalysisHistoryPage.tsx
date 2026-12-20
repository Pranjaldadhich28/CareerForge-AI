import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteAnalysis, listAnalyses } from '../api/analysis';
import { parseAnalysisError } from '../api/errors';
import { ConfirmButton } from '../components/ConfirmButton';
import type { AnalysisStatus, AnalysisSummary } from '../types/analysis';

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

function statusBadge(status: AnalysisStatus): { label: string; classes: string } {
  if (status === 'done') {
    return {
      label: 'Done',
      classes: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    };
  }
  if (status === 'failed') {
    return {
      label: 'Failed',
      classes: 'border-red-200 bg-red-50 text-red-700',
    };
  }
  return {
    label: 'Analyzing',
    classes: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  };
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

export function AnalysisHistoryPage() {
  const [analyses, setAnalyses] = useState<AnalysisSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    listAnalyses()
      .then((data) => {
        if (active) setAnalyses(data);
      })
      .catch((err) => {
        if (!active) return;
        const parsed = parseAnalysisError(err, 'analysis');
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
      const data = await listAnalyses();
      setAnalyses(data);
    } catch (err) {
      const parsed = parseAnalysisError(err, 'analysis');
      setError(parsed.message);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    setError('');
    try {
      await deleteAnalysis(id);
      setAnalyses((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      const parsed = parseAnalysisError(err, 'analysis');
      setError(parsed.message);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-indigo-600">History</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Analysis History
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Review your saved resume vs job description estimated alignment reports.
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
            to="/analyzer"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            New Analysis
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
            <span>Loading your analyses...</span>
          </div>
        ) : analyses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-base font-medium text-slate-900">No analyses yet.</p>
            <p className="mt-1.5 text-sm text-slate-600">
              Upload a resume and compare it against a job description to see your first
              report.
            </p>
            <Link
              to="/analyzer"
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Start an Analysis
            </Link>
          </div>
        ) : (
          <ul className="space-y-4">
            {analyses.map((item) => {
              const badge = statusBadge(item.status);
              const showScore = item.status === 'done' && item.alignment_score !== null;

              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <Link
                      to={`/analyses/${item.id}`}
                      className="min-w-0 flex-1 rounded focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="truncate text-base font-semibold text-slate-900 hover:text-indigo-700">
                          {item.resume_filename}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                        {showScore ? (
                          <span
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${scoreBadgeClasses(
                              item.alignment_score ?? 0,
                            )}`}
                          >
                            {item.alignment_score}/100 est.
                          </span>
                        ) : (
                          <span className="shrink-0 text-xs font-medium text-slate-400">
                            &mdash;
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Created {formatDate(item.created_at)}
                      </p>
                    </Link>

                    <div className="flex items-start gap-2 sm:items-center">
                      <Link
                        to={`/analyses/${item.id}`}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        View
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
