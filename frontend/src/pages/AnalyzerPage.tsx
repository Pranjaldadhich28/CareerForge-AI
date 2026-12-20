import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createAnalysis } from '../api/analysis';
import { parseAnalysisError } from '../api/errors';
import { deleteResume, listResumes, uploadResume } from '../api/resumes';
import { ConfirmButton } from '../components/ConfirmButton';
import type { ResumeSummary } from '../types/analysis';

const MAX_PDF_BYTES = 5 * 1024 * 1024;
const JD_MIN_CHARS = 50;
const JD_MAX_CHARS = 8000;

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function AnalyzerPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [resumes, setResumes] = useState<ResumeSummary[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<number | null>(null);
  const [isLoadingResumes, setIsLoadingResumes] = useState(true);
  const [resumesError, setResumesError] = useState('');

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');
  const [deletingResumeId, setDeletingResumeId] = useState<number | null>(null);

  const [jobDescription, setJobDescription] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [analysisFieldErrors, setAnalysisFieldErrors] = useState<
    Record<string, string>
  >({});
  const [showHistoryLinkOnError, setShowHistoryLinkOnError] = useState(false);

  useEffect(() => {
    let active = true;

    listResumes()
      .then((data) => {
        if (!active) return;
        setResumes(data);
        setSelectedResumeId((current) => {
          if (current && data.some((item) => item.id === current)) {
            return current;
          }
          return data[0]?.id ?? null;
        });
      })
      .catch((error) => {
        if (!active) return;
        const parsed = parseAnalysisError(error, 'resume');
        setResumesError(parsed.message);
      })
      .finally(() => {
        if (active) setIsLoadingResumes(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadError('');
    setUploadSuccess('');

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Only PDF files are allowed.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size === 0) {
      setUploadError('The selected file is empty.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_PDF_BYTES) {
      setUploadError('File size must not exceed 5 MB.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsUploading(true);
    try {
      const created = await uploadResume(file);
      setResumes((prev) => [created, ...prev]);
      setSelectedResumeId(created.id);
      setUploadSuccess(`Uploaded "${created.original_filename}".`);
    } catch (error) {
      const parsed = parseAnalysisError(error, 'resume');
      setUploadError(parsed.fieldErrors.file || parsed.message);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteResume = async (resumeId: number) => {
    setDeletingResumeId(resumeId);
    setResumesError('');
    setUploadSuccess('');
    try {
      await deleteResume(resumeId);
      setResumes((prev) => {
        const updated = prev.filter((item) => item.id !== resumeId);
        setSelectedResumeId((current) => {
          if (current === resumeId) {
            return updated[0]?.id ?? null;
          }
          return current;
        });
        return updated;
      });
    } catch (error) {
      const parsed = parseAnalysisError(error, 'resume');
      setResumesError(parsed.message);
    } finally {
      setDeletingResumeId(null);
    }
  };

  const jdLength = jobDescription.trim().length;
  const isJdValid = jdLength >= JD_MIN_CHARS && jdLength <= JD_MAX_CHARS;
  const canSubmit =
    Boolean(selectedResumeId) && isJdValid && !isAnalyzing && !isUploading;

  const handleAnalyzeSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || !selectedResumeId) return;

    setAnalysisError('');
    setAnalysisFieldErrors({});
    setShowHistoryLinkOnError(false);
    setIsAnalyzing(true);

    try {
      const created = await createAnalysis({
        resume_id: selectedResumeId,
        job_description: jobDescription.trim(),
      });
      navigate(`/analyses/${created.id}`, { replace: true });
    } catch (error) {
      const parsed = parseAnalysisError(error, 'create');
      setAnalysisError(parsed.message);
      setAnalysisFieldErrors(parsed.fieldErrors);
      setShowHistoryLinkOnError(Boolean(parsed.showHistoryLink));
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-indigo-600">Resume Analyzer</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Analyze Resume vs Job Description
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Select a PDF resume and paste a target job description to generate an
            estimated alignment report.
          </p>
        </div>
        <Link
          to="/analyses"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          View history
        </Link>
      </div>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">1. Choose a Resume</h2>
            <p className="mt-1 text-xs text-slate-500">
              PDF only, maximum 5 MB. Uploaded resumes stay private to your account.
            </p>
          </div>
          <label
            htmlFor="resume-file-upload"
            className={`inline-flex items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 focus-within:ring-2 focus-within:ring-indigo-500 ${
              isUploading || isAnalyzing
                ? 'cursor-not-allowed opacity-60'
                : 'cursor-pointer'
            }`}
          >
            {isUploading ? 'Uploading...' : 'Upload new PDF'}
            <input
              ref={fileInputRef}
              id="resume-file-upload"
              type="file"
              accept=".pdf,application/pdf"
              disabled={isUploading || isAnalyzing}
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {uploadError}
          </div>
        )}

        {uploadSuccess && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
          >
            {uploadSuccess}
          </div>
        )}

        {resumesError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {resumesError}
          </div>
        )}

        <div className="mt-5">
          {isLoadingResumes ? (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              <span>Loading your resumes...</span>
            </div>
          ) : resumes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
              No resumes uploaded yet. Upload a PDF above to get started.
            </div>
          ) : (
            <ul className="space-y-3" aria-label="Uploaded resumes">
              {resumes.map((resume) => {
                const isSelected = resume.id === selectedResumeId;
                return (
                  <li
                    key={resume.id}
                    className={`rounded-xl border p-4 transition ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <label className="flex flex-1 cursor-pointer items-start gap-3">
                        <input
                          type="radio"
                          name="selected_resume"
                          checked={isSelected}
                          disabled={isAnalyzing}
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

                      <ConfirmButton
                        label="Delete"
                        warningMessage="This will also delete all analyses created from this resume."
                        disabled={isAnalyzing}
                        isBusy={deletingResumeId === resume.id}
                        onConfirm={() => handleDeleteResume(resume.id)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <form
        onSubmit={handleAnalyzeSubmit}
        noValidate
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
      >
        <h2 className="text-lg font-semibold text-slate-900">
          2. Paste Job Description
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Avoid pasting confidential or sensitive personal details. Minimum{' '}
          {JD_MIN_CHARS} characters, maximum {JD_MAX_CHARS} characters.
        </p>

        <div className="mt-4">
          <label
            htmlFor="job-description"
            className="block text-sm font-medium text-slate-700"
          >
            Job description
          </label>
          <textarea
            id="job-description"
            rows={8}
            disabled={isAnalyzing}
            value={jobDescription}
            onChange={(event) => setJobDescription(event.target.value)}
            aria-invalid={Boolean(
              analysisFieldErrors.job_description || (jdLength > 0 && !isJdValid),
            )}
            aria-describedby="jd-char-count"
            placeholder="Paste the full job description including required skills and responsibilities..."
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm leading-6 text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50"
          />
          <div
            id="jd-char-count"
            className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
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
                jdLength > JD_MAX_CHARS ? 'font-medium text-red-600' : 'text-slate-500'
              }
            >
              {jdLength} / {JD_MAX_CHARS}
            </span>
          </div>
          {analysisFieldErrors.job_description && (
            <p className="mt-1 text-xs text-red-600">
              {analysisFieldErrors.job_description}
            </p>
          )}
        </div>

        {analysisError && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <p>{analysisError}</p>
            {showHistoryLinkOnError && (
              <Link
                to="/analyses"
                className="mt-2 inline-block font-semibold text-red-800 underline hover:text-red-900 focus:outline-none focus:ring-2 focus:ring-red-500 rounded"
              >
                Check History
              </Link>
            )}
          </div>
        )}

        {isAnalyzing && (
          <div
            role="status"
            className="mt-5 flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
          >
            <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            <span>Analyzing... this can take 30-60 seconds.</span>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            Results provide an estimated alignment based on your uploaded resume text.
          </p>
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto cursor-pointer"
          >
            {isAnalyzing ? 'Analyzing...' : 'Run Analysis'}
          </button>
        </div>
      </form>
    </main>
  );
}
