import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProgress, parseProgressError } from '../api/progress';
import { TrendLineChart } from '../components/progress/TrendLineChart';
import { getRoundTypeLabel } from '../types/interview';
import type { ProgressResponse } from '../types/progress';
import {
  formatScore,
  formatShortDate,
  formatShortDateTime,
  getScoreChangeDisplay,
} from '../utils/progressFormat';

function barColorClass(score: number): string {
  if (score >= 75) return 'bg-emerald-600';
  if (score >= 50) return 'bg-indigo-600';
  return 'bg-amber-500';
}

export function ProgressPage() {
  const [data, setData] = useState<ProgressResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    const activeRequestId = ++requestIdRef.current;

    getProgress()
      .then((response) => {
        if (mountedRef.current && activeRequestId === requestIdRef.current) {
          setData(response);
        }
      })
      .catch((err) => {
        if (mountedRef.current && activeRequestId === requestIdRef.current) {
          setError(parseProgressError(err));
        }
      })
      .finally(() => {
        if (mountedRef.current && activeRequestId === requestIdRef.current) {
          setIsLoading(false);
        }
      });

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleRefresh = async () => {
    const activeRequestId = ++requestIdRef.current;
    setIsRefreshing(true);
    setError('');
    try {
      const response = await getProgress();
      if (mountedRef.current && activeRequestId === requestIdRef.current) {
        setData(response);
      }
    } catch (err) {
      if (mountedRef.current && activeRequestId === requestIdRef.current) {
        setError(parseProgressError(err));
      }
    } finally {
      if (mountedRef.current && activeRequestId === requestIdRef.current) {
        setIsRefreshing(false);
        setIsLoading(false);
      }
    }
  };

  const interviewPoints =
    data?.interviews.trend
      .filter((item): item is typeof item & { overall_score: number } => {
        return item.overall_score !== null;
      })
      .map((item) => ({
        id: item.id,
        dateLabel: formatShortDate(item.completed_at),
        dateTimeLabel: formatShortDateTime(item.completed_at),
        value: item.overall_score,
        detail: `${getRoundTypeLabel(item.round_type)} (${item.question_count} Qs)`,
      })) ?? [];

  const analysisPoints =
    data?.analyses.trend
      .filter((item): item is typeof item & { alignment_score: number } => {
        return item.alignment_score !== null;
      })
      .map((item) => ({
        id: item.id,
        dateLabel: formatShortDate(item.created_at),
        dateTimeLabel: formatShortDateTime(item.created_at),
        value: item.alignment_score,
        detail: item.resume_filename,
      })) ?? [];

  const hasAnyTrendData = interviewPoints.length > 0 || analysisPoints.length > 0;
  const scoreChange = getScoreChangeDisplay(
    data?.summary.interview_score_change ?? null,
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-indigo-600">Progress</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Your Prep Progress
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Track estimated mock interview scores and resume alignment trends over time.
          </p>
        </div>

        <button
          type="button"
          disabled={isLoading || isRefreshing}
          onClick={() => void handleRefresh()}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {isRefreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void handleRefresh()}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="mt-8 space-y-6" aria-busy="true" aria-label="Loading progress">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="h-3 w-24 rounded bg-slate-200" />
                <div className="mt-4 h-7 w-16 rounded bg-slate-200" />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            <span>Loading your progress data...</span>
          </div>
        </div>
      ) : !data && error ? null : !data || !hasAnyTrendData ? (
        <section className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-base font-medium text-slate-900">
            No progress yet. Complete an interview or analyze a resume to get started.
          </p>
          <p className="mt-1.5 text-sm text-slate-600">
            Once you complete your first resume analysis or mock interview, your charts
            and focus areas will appear here.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/interviews/new"
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Start an Interview
            </Link>
            <Link
              to="/analyzer"
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              Analyze a Resume
            </Link>
          </div>
        </section>
      ) : (
        <div className="mt-8 space-y-6">
          <section
            aria-label="Progress summary"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Interviews Completed
              </p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                {data.summary.interviews_completed}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Analyses Done
              </p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                {data.summary.analyses_done}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Latest Interview Score
              </p>
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                <p className="text-2xl font-bold tracking-tight text-slate-900">
                  {data.summary.latest_interview_score !== null
                    ? `${formatScore(data.summary.latest_interview_score)}/100`
                    : '—'}
                </p>
                {data.summary.latest_interview_score !== null && (
                  <span className={`text-xs font-semibold ${scoreChange.classes}`}>
                    <span aria-hidden="true">
                      {scoreChange.arrow} {scoreChange.text}
                    </span>
                    <span className="sr-only">{scoreChange.srText}</span>
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Latest Alignment Score
              </p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                {data.summary.latest_alignment_score !== null
                  ? `${formatScore(data.summary.latest_alignment_score)}/100`
                  : '—'}
              </p>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <TrendLineChart
              title="Interview Scores Over Time"
              subtitle="Last 20 completed mock interviews (indicative estimates)."
              metricLabel="Interview score"
              points={interviewPoints}
              strokeColor="#4f46e5"
              emptyMessage="Complete an interview to see your score trend."
            />

            <TrendLineChart
              title="Resume Alignment Over Time"
              subtitle="Last 20 completed resume analyses (estimated alignment)."
              metricLabel="Alignment score"
              points={analysisPoints}
              strokeColor="#059669"
              emptyMessage="Analyze a resume to see your alignment trend."
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">
                Performance by Round
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Average and best estimated scores across completed interview rounds.
              </p>

              {data.interviews.by_round.length === 0 ? (
                <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
                  Complete an interview to see round-wise performance.
                </p>
              ) : (
                <ul className="mt-5 space-y-4">
                  {data.interviews.by_round.map((round) => {
                    const avgPct = Math.max(0, Math.min(100, round.average_score));
                    const label = getRoundTypeLabel(round.round_type);
                    return (
                      <li key={round.round_type}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                          <span className="font-medium text-slate-900">{label}</span>
                          <span className="text-xs text-slate-600">
                            Avg{' '}
                            <span className="font-semibold text-slate-900">
                              {formatScore(round.average_score)}
                            </span>
                            {' · '}Best{' '}
                            <span className="font-semibold text-slate-900">
                              {formatScore(round.best_score)}
                            </span>
                            {' · '}
                            {round.count} {round.count === 1 ? 'session' : 'sessions'}
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={`${label} average score`}
                          aria-valuenow={Math.round(avgPct)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColorClass(
                              round.average_score,
                            )}`}
                            style={{ width: `${avgPct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">
                Areas to work on
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Recurring coaching suggestions from your most recent completed
                interviews.
              </p>

              {data.interviews.recent_improvement_areas.length === 0 ? (
                <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
                  Complete an interview to see focus areas.
                </p>
              ) : (
                <ul className="mt-5 space-y-2.5">
                  {data.interviews.recent_improvement_areas.map((area, index) => (
                    <li
                      key={`${index}-${area}`}
                      className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm leading-5 text-slate-800"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600"
                      />
                      <span>{area}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
