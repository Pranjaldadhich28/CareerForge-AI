import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteAnalysis } from '../api/analysis';
import { getAnalysisErrorMessage, parseAnalysisError } from '../api/errors';
import { ConfirmButton } from '../components/ConfirmButton';
import { ScoreBar } from '../components/ScoreBar';
import { useAnalysisPolling } from '../hooks/useAnalysisPolling';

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

function ChipList({
  items,
  tone,
  emptyText,
}: {
  items: string[];
  tone: 'matched' | 'missing';
  emptyText: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }

  const chipClasses =
    tone === 'matched'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
      : 'border-amber-200 bg-amber-50 text-amber-800';

  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item, index) => (
        <li
          key={`${item}-${index}`}
          className={`rounded-full border px-3 py-1 text-xs font-medium ${chipClasses}`}
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

export function AnalysisResultPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    analysis,
    isLoading,
    error,
    pollWarning,
    hasTimedOut,
    isChecking,
    checkAgain,
    stopPolling,
  } = useAnalysisPolling(id);

  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!analysis) return;
    // Stop polling immediately so a deleted analysis never triggers a 404 poll.
    stopPolling();
    setIsDeleting(true);
    setDeleteError('');
    try {
      await deleteAnalysis(analysis.id);
      navigate('/analyses', { replace: true });
    } catch (err) {
      const parsed = parseAnalysisError(err, 'analysis');
      setDeleteError(parsed.message);
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <span>Loading analysis report...</span>
        </div>
      </main>
    );
  }

  if (error || !analysis) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
        >
          {error || 'Analysis not found.'}
        </div>
        <Link
          to="/analyses"
          className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          Back to History
        </Link>
      </main>
    );
  }

  const isInProgress =
    analysis.status === 'pending' || analysis.status === 'processing';
  const result = analysis.result;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Link
            to="/analyses"
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
          >
            &larr; Back to History
          </Link>
          <h1 className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {analysis.resume_filename}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{formatDate(analysis.created_at)}</span>
            {analysis.model_name && (
              <>
                <span>&middot;</span>
                <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                  {analysis.model_name}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-2 sm:items-center">
          <Link
            to="/analyzer"
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            New Analysis
          </Link>
          <ConfirmButton label="Delete" isBusy={isDeleting} onConfirm={handleDelete} />
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {deleteError}
        </div>
      )}

      {isInProgress && (
        <section className="mt-8 rounded-2xl border border-indigo-200 bg-white p-8 shadow-xs">
          <div className="flex flex-col items-center text-center">
            <span className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
            <span className="mt-4 inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-xs font-medium text-indigo-700">
              {analysis.status === 'processing' ? 'Processing' : 'Queued'}
            </span>
            <h2 className="mt-3 text-lg font-semibold text-slate-900">
              {hasTimedOut
                ? 'This is taking longer than expected.'
                : 'Analyzing your resume...'}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-600">
              {hasTimedOut
                ? 'You can check again below or return to your History page later.'
                : 'This usually takes under a minute. This page will update automatically.'}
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

      {analysis.status === 'failed' && (
        <section className="mt-8 rounded-2xl border border-red-200 bg-white p-8 shadow-xs">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                Failed
              </span>
              <h2 className="mt-2 text-lg font-semibold text-slate-900">
                Analysis could not be completed
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {getAnalysisErrorMessage(analysis.error_code)}
              </p>
            </div>
            <Link
              to="/analyzer"
              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Try again
            </Link>
          </div>
        </section>
      )}

      {analysis.status === 'done' && !result && (
        <section className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
          Report details are unavailable for this analysis.
        </section>
      )}

      {analysis.status === 'done' && result && (
        <>
          <section className="mt-6">
            <ScoreBar score={analysis.alignment_score ?? 0} />
          </section>

          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-lg font-semibold text-slate-900">Summary</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">
              {result.summary}
            </p>
          </section>

          <section className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">Skills Matched</h2>
              <p className="mt-1 text-xs text-slate-500">
                Capabilities and technologies compared with the job description.
              </p>
              <div className="mt-3">
                <ChipList
                  items={result.matched_skills}
                  tone="matched"
                  emptyText="No matched skills were identified."
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">Skills Missing</h2>
              <p className="mt-1 text-xs text-slate-500">
                Capabilities and technologies compared with the job description.
              </p>
              <div className="mt-3">
                <ChipList
                  items={result.missing_skills}
                  tone="missing"
                  emptyText="No missing skills were identified."
                />
              </div>
            </div>
          </section>

          <section className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">
                ATS Keywords Found
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Exact phrases from the job description that applicant tracking systems
                may look for.
              </p>
              <div className="mt-3">
                <ChipList
                  items={result.keywords.present}
                  tone="matched"
                  emptyText="No matching keywords listed."
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">
                ATS Keywords Missing
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Exact phrases from the job description that applicant tracking systems
                may look for.
              </p>
              <div className="mt-3">
                <ChipList
                  items={result.keywords.missing}
                  tone="missing"
                  emptyText="No missing keywords listed."
                />
              </div>
            </div>
          </section>

          <section className="mt-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Improvement Suggestions
            </h2>
            {result.suggestions.length === 0 ? (
              <p className="mt-3 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                No improvement suggestions were provided.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {result.suggestions.map((suggestion, index) => (
                  <article
                    key={`${suggestion.section}-${index}`}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                      {suggestion.section}
                    </span>
                    <p className="mt-3 text-sm font-medium text-slate-900">
                      {suggestion.issue}
                    </p>
                    <p className="mt-1.5 text-sm leading-6 text-slate-600">
                      {suggestion.improvement}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
