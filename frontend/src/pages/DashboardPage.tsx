import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProgress } from '../api/progress';
import { useAuth } from '../context/authContext';
import type { ProgressSummary } from '../types/progress';
import { formatScore, getScoreChangeDisplay } from '../utils/progressFormat';

const COMING_SOON_MODULES = [
  {
    title: 'Voice Interview',
    description:
      'Practice spoken HR and technical mock interviews with microphone input and adaptive AI follow-ups.',
  },
];

export function DashboardPage() {
  const { user } = useAuth();
  const displayName = user?.first_name || user?.email || 'there';
  const [progressSummary, setProgressSummary] = useState<ProgressSummary | null>(null);
  const [isProgressLoading, setIsProgressLoading] = useState(true);

  useEffect(() => {
    let active = true;

    getProgress()
      .then((response) => {
        if (active) {
          setProgressSummary(response.summary);
        }
      })
      .catch(() => {
        // Keep Dashboard unaffected if the optional summary fetch fails.
        if (active) {
          setProgressSummary(null);
        }
      })
      .finally(() => {
        if (active) {
          setIsProgressLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const scoreChange = getScoreChangeDisplay(
    progressSummary?.interview_score_change ?? null,
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <p className="text-sm font-medium text-indigo-600">Dashboard</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Welcome, {displayName}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Signed in as <span className="font-medium text-slate-800">{user?.email}</span>
          . Launch the Resume Analyzer below or explore upcoming modules.
        </p>
      </section>

      <section className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <article className="flex flex-col justify-between rounded-xl border border-indigo-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">Resume Analyzer</h2>
              <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                Ready
              </span>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Upload a PDF resume and compare it against a target job description for
              skill gaps and evidence-based suggestions.
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-2">
            <Link
              to="/analyzer"
              className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Open Resume Analyzer
            </Link>
            <Link
              to="/analyses"
              className="inline-flex w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              View analysis history
            </Link>
          </div>
        </article>

        <article className="flex flex-col justify-between rounded-xl border border-indigo-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">Interview Coach</h2>
              <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                Ready
              </span>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Practice role-specific mock interviews and get structured feedback, sample
              answers, and a targeted practice plan.
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-2">
            <Link
              to="/interviews/new"
              className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            >
              Start Interview Coach
            </Link>
            <Link
              to="/interviews"
              className="inline-flex w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              View interview history
            </Link>
          </div>
        </article>

        {COMING_SOON_MODULES.map((module) => (
          <article
            key={module.title}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold text-slate-900">{module.title}</h2>
                <span className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                  Coming soon
                </span>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                {module.description}
              </p>
            </div>

            <button
              type="button"
              disabled
              className="mt-6 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-medium text-slate-500"
            >
              Coming soon
            </button>
          </article>
        ))}
      </section>

      <section aria-label="Progress snapshot" className="mt-8">
        {isProgressLoading ? (
          <div className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white p-5" />
        ) : (
          <Link
            to="/progress"
            className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50/30 focus:outline-none focus:ring-2 focus:ring-indigo-500 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="text-sm font-semibold text-slate-900">Your Progress</p>
              {progressSummary &&
              (progressSummary.latest_interview_score !== null ||
                progressSummary.latest_alignment_score !== null) ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                  <span>
                    Latest interview:{' '}
                    <span className="font-semibold text-slate-900">
                      {progressSummary.latest_interview_score !== null
                        ? `${formatScore(progressSummary.latest_interview_score)}/100`
                        : '—'}
                    </span>
                    {progressSummary.latest_interview_score !== null && (
                      <span className={`ml-1.5 font-semibold ${scoreChange.classes}`}>
                        <span aria-hidden="true">
                          {scoreChange.arrow} {scoreChange.text}
                        </span>
                        <span className="sr-only">{scoreChange.srText}</span>
                      </span>
                    )}
                  </span>
                  <span>
                    Latest alignment:{' '}
                    <span className="font-semibold text-slate-900">
                      {progressSummary.latest_alignment_score !== null
                        ? `${formatScore(progressSummary.latest_alignment_score)}/100`
                        : '—'}
                    </span>
                  </span>
                </div>
              ) : (
                <p className="mt-0.5 text-xs text-slate-500">
                  Track your mock interview scores and resume alignment trends over
                  time.
                </p>
              )}
            </div>
            <span className="shrink-0 text-sm font-semibold text-indigo-600">
              View progress &rarr;
            </span>
          </Link>
        )}
      </section>
    </main>
  );
}
