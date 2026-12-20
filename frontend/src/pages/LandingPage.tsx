import { Link } from 'react-router-dom';
import { useAuth } from '../context/authContext';

const FEATURES = [
  {
    title: 'Resume Analyzer',
    description:
      'Compare your resume against a target job description to surface matched skills, gaps, and evidence-backed suggestions.',
  },
  {
    title: 'Voice Interview',
    description:
      'Practice spoken HR and technical mock interviews where the interviewer speaks questions and listens to your answers.',
  },
  {
    title: 'Interview Coach',
    description:
      'Receive specific, round-wise feedback and practical exercises to strengthen clarity, depth, and technical correctness.',
  },
];

export function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <section className="mx-auto max-w-3xl text-center">
        <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
          AI Career Preparation Platform
        </span>
        <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Prepare smarter for your next role with{' '}
          <span className="bg-gradient-to-r from-indigo-600 to-blue-600 bg-clip-text text-transparent">
            CareerForge AI
          </span>
        </h1>
        <p className="mt-5 text-base leading-7 text-slate-600 sm:text-lg">
          Analyze your resume honestly against job descriptions, practice voice-first
          mock interviews, and build a focused improvement plan without guesswork.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          {isAuthenticated ? (
            <Link
              to="/dashboard"
              className="w-full rounded-lg bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 sm:w-auto"
            >
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/register"
                className="w-full rounded-lg bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 sm:w-auto"
              >
                Create free account
              </Link>
              <Link
                to="/login"
                className="w-full rounded-lg border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 sm:w-auto"
              >
                Log in
              </Link>
            </>
          )}
        </div>
      </section>

      <section className="mt-20 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((feature) => (
          <div
            key={feature.title}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <h2 className="text-lg font-semibold text-slate-900">{feature.title}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {feature.description}
            </p>
          </div>
        ))}
      </section>
    </main>
  );
}
