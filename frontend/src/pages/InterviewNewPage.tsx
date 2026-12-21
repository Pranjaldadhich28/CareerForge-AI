import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { parseAnalysisError, parseInterviewError } from '../api/errors';
import { createInterview } from '../api/interviews';
import { listResumes } from '../api/resumes';
import type { ResumeSummary } from '../types/analysis';
import { ROUND_TYPE_OPTIONS } from '../types/interview';
import type { InterviewRoundType } from '../types/interview';

const JD_MIN_CHARS = 50;
const JD_MAX_CHARS = 8000;
const QUESTION_COUNTS = [3, 4, 5, 6, 7, 8] as const;

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function InterviewNewPage() {
  const navigate = useNavigate();

  const [resumes, setResumes] = useState<ResumeSummary[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<number | null>(null);
  const [isLoadingResumes, setIsLoadingResumes] = useState(true);
  const [resumesError, setResumesError] = useState('');

  const [jobDescription, setJobDescription] = useState('');
  const [roundType, setRoundType] = useState<InterviewRoundType>('technical');
  const [questionCount, setQuestionCount] = useState<number>(5);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;

    listResumes()
      .then((data) => {
        if (!active) return;
        setResumes(data);
        setSelectedResumeId(data[0]?.id ?? null);
      })
      .catch((err) => {
        if (!active) return;
        const parsed = parseAnalysisError(err, 'resume');
        setResumesError(parsed.message);
      })
      .finally(() => {
        if (active) setIsLoadingResumes(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const jdLength = jobDescription.trim().length;
  const isJdValid = jdLength >= JD_MIN_CHARS && jdLength <= JD_MAX_CHARS;
  const canSubmit = Boolean(selectedResumeId) && isJdValid && !isSubmitting;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || !selectedResumeId) return;

    setError('');
    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const created = await createInterview({
        resume_id: selectedResumeId,
        job_description: jobDescription.trim(),
        round_type: roundType,
        question_count: questionCount,
      });
      navigate(`/interviews/${created.id}`, { replace: true });
    } catch (err) {
      const parsed = parseInterviewError(err, 'create');
      setError(parsed.message);
      setFieldErrors(parsed.fieldErrors);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-indigo-600">Interview Coach</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Start a Mock Interview
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Choose a resume, target job description, round type, and number of
            questions.
          </p>
        </div>
        <Link
          to="/interviews"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          View history
        </Link>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                1. Choose a Resume
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Questions are tailored to your resume and target job description.
              </p>
            </div>
            <Link
              to="/analyzer"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
            >
              Upload a new PDF &rarr;
            </Link>
          </div>

          {resumesError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {resumesError}
            </div>
          )}

          <div className="mt-4">
            {isLoadingResumes ? (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                <span>Loading your resumes...</span>
              </div>
            ) : resumes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
                <p>No resumes uploaded yet.</p>
                <Link
                  to="/analyzer"
                  className="mt-3 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  Go to Resume Analyzer to upload
                </Link>
              </div>
            ) : (
              <ul className="space-y-2.5" aria-label="Uploaded resumes">
                {resumes.map((resume) => {
                  const isSelected = resume.id === selectedResumeId;
                  return (
                    <li
                      key={resume.id}
                      className={`rounded-xl border p-3.5 transition ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="radio"
                          name="resume_id"
                          checked={isSelected}
                          disabled={isSubmitting}
                          onChange={() => setSelectedResumeId(resume.id)}
                          className="mt-1 h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {resume.original_filename}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {resume.page_count}{' '}
                            {resume.page_count === 1 ? 'page' : 'pages'} &middot;
                            Uploaded {formatDate(resume.created_at)}
                          </p>
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900">
            2. Round Type &amp; Questions
          </h2>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {ROUND_TYPE_OPTIONS.map((option) => {
              const isSelected = roundType === option.value;
              return (
                <label
                  key={option.value}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="round_type"
                    value={option.value}
                    checked={isSelected}
                    disabled={isSubmitting}
                    onChange={() => setRoundType(option.value)}
                    className="mt-1 h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {option.label}
                    </p>
                    <p className="mt-0.5 text-xs leading-5 text-slate-600">
                      {option.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="mt-5">
            <label
              htmlFor="question-count"
              className="block text-sm font-medium text-slate-700"
            >
              Number of questions
            </label>
            <select
              id="question-count"
              value={questionCount}
              disabled={isSubmitting}
              onChange={(event) => setQuestionCount(Number(event.target.value))}
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 sm:w-40"
            >
              {QUESTION_COUNTS.map((count) => (
                <option key={count} value={count}>
                  {count} questions
                </option>
              ))}
            </select>
            {fieldErrors.question_count && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.question_count}</p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900">
            3. Paste Job Description
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Minimum {JD_MIN_CHARS} characters, maximum {JD_MAX_CHARS} characters.
          </p>

          <div className="mt-4">
            <label
              htmlFor="interview-jd"
              className="block text-sm font-medium text-slate-700"
            >
              Job description
            </label>
            <textarea
              id="interview-jd"
              rows={7}
              disabled={isSubmitting}
              value={jobDescription}
              onChange={(event) => setJobDescription(event.target.value)}
              placeholder="Paste the job description for the role you want to practice..."
              className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm leading-6 text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50"
            />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={
                  jdLength === 0
                    ? 'text-slate-500'
                    : isJdValid
                      ? 'text-emerald-700'
                      : 'text-red-600'
                }
              >
                {jdLength === 0
                  ? `Enter at least ${JD_MIN_CHARS} characters.`
                  : jdLength < JD_MIN_CHARS
                    ? `${JD_MIN_CHARS - jdLength} more characters needed.`
                    : jdLength > JD_MAX_CHARS
                      ? `${jdLength - JD_MAX_CHARS} characters over the limit.`
                      : 'Length looks good.'}
              </span>
              <span
                className={
                  jdLength > JD_MAX_CHARS
                    ? 'font-medium text-red-600'
                    : 'text-slate-500'
                }
              >
                {jdLength} / {JD_MAX_CHARS}
              </span>
            </div>
            {fieldErrors.job_description && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.job_description}</p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {isSubmitting && (
            <div
              role="status"
              className="mt-5 flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
            >
              <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              <span>Submitting...</span>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              Scores are AI-generated indicative estimates for practice only.
            </p>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto cursor-pointer"
            >
              {isSubmitting ? 'Submitting...' : 'Start Interview'}
            </button>
          </div>
        </section>
      </form>
    </main>
  );
}
