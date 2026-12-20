import { useAuth } from '../context/authContext';

const MODULES = [
  {
    title: 'Resume Analyzer',
    description:
      'Upload a PDF resume and compare it against a target job description for skill gaps and evidence-based suggestions.',
  },
  {
    title: 'Voice Interview',
    description:
      'Practice spoken HR and technical mock interviews with microphone input and adaptive AI follow-ups.',
  },
  {
    title: 'Interview Coach',
    description:
      'Review round-wise feedback, missed concepts, stronger answer structures, and focused improvement exercises.',
  },
];

export function DashboardPage() {
  const { user } = useAuth();
  const displayName = user?.first_name || user?.email || 'there';

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <p className="text-sm font-medium text-indigo-600">Dashboard</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Welcome, {displayName}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Signed in as <span className="font-medium text-slate-800">{user?.email}</span>
          . CareerForge AI modules are listed below and will roll out in upcoming
          phases.
        </p>
      </section>

      <section className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {MODULES.map((module) => (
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
    </main>
  );
}
