import type { InterviewDetail } from '../../types/interview';
import { ScoreBar } from '../ScoreBar';

interface InterviewFeedbackReportProps {
  session: InterviewDetail;
}

function PointList({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: 'positive' | 'missing' | 'warning';
}) {
  if (items.length === 0) return null;

  const headingClasses =
    tone === 'positive'
      ? 'text-emerald-800'
      : tone === 'missing'
        ? 'text-amber-800'
        : 'text-red-800';
  const dotClasses =
    tone === 'positive'
      ? 'bg-emerald-500'
      : tone === 'missing'
        ? 'bg-amber-500'
        : 'bg-red-500';

  return (
    <div>
      <h4 className={`text-xs font-semibold uppercase tracking-wide ${headingClasses}`}>
        {title}
      </h4>
      <ul className="mt-2 space-y-1.5">
        {items.map((item, idx) => (
          <li
            key={`${title}-${idx}`}
            className="flex items-start gap-2 text-sm leading-6 text-slate-700"
          >
            <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${dotClasses}`} />
            <span className="whitespace-pre-wrap">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InterviewFeedbackReport({ session }: InterviewFeedbackReportProps) {
  const { feedback, questions } = session;

  if (!feedback) {
    return (
      <section className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
        Feedback details are unavailable for this interview session.
      </section>
    );
  }

  const questionByOrder = new Map(questions.map((q) => [q.order, q]));

  return (
    <div className="mt-6 space-y-6">
      <ScoreBar
        score={session.overall_score ?? 0}
        title="Overall interview score"
        subtitle="Indicative estimate, not a hiring prediction."
      />

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">Summary</h2>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
          {feedback.summary}
        </p>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Strengths</h2>
          {feedback.strengths.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No strengths recorded.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {feedback.strengths.map((item, idx) => (
                <li
                  key={`strength-${idx}`}
                  className="flex items-start gap-2 text-sm leading-6 text-slate-700"
                >
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                  <span className="whitespace-pre-wrap">{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Improvement Areas</h2>
          {feedback.improvement_areas.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No improvement areas recorded.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {feedback.improvement_areas.map((item, idx) => (
                <li
                  key={`improve-${idx}`}
                  className="flex items-start gap-2 text-sm leading-6 text-slate-700"
                >
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span className="whitespace-pre-wrap">{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">
          Question-by-Question Feedback
        </h2>
        <div className="mt-4 space-y-4">
          {feedback.questions.map((qf) => {
            const sourceQuestion = questionByOrder.get(qf.order);
            const wasSkipped =
              sourceQuestion?.skipped || !sourceQuestion?.answer_text.trim();

            return (
              <details
                key={qf.order}
                open={qf.order === 1}
                className="group rounded-xl border border-slate-200 bg-white shadow-xs"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-5 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-500 rounded-xl">
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                      Question {qf.order}
                    </span>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {sourceQuestion?.text ?? `Question ${qf.order}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {wasSkipped && (
                      <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                        Skipped
                      </span>
                    )}
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        qf.score >= 7
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : qf.score >= 4
                            ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                            : 'border-amber-200 bg-amber-50 text-amber-700'
                      }`}
                    >
                      {qf.score} / 10
                    </span>
                  </div>
                </summary>

                <div className="space-y-4 border-t border-slate-200 p-5">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Your answer
                    </h4>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                      {wasSkipped
                        ? 'Skipped (not answered).'
                        : sourceQuestion?.answer_text}
                    </p>
                  </div>

                  <PointList
                    title="What you got right"
                    items={qf.correct_points}
                    tone="positive"
                  />
                  <PointList
                    title="What was missed"
                    items={qf.missing_points}
                    tone="missing"
                  />
                  <PointList
                    title="What to correct"
                    items={qf.incorrect_points}
                    tone="warning"
                  />

                  <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                      Sample stronger answer
                    </h4>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-800">
                      {qf.sample_answer}
                    </p>
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Practice Plan</h2>
        {feedback.practice_plan.length === 0 ? (
          <p className="mt-3 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No practice plan items were provided.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {feedback.practice_plan.map((item, idx) => (
              <article
                key={`plan-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <p className="text-sm font-semibold text-indigo-700">{item.focus}</p>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {item.action}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
