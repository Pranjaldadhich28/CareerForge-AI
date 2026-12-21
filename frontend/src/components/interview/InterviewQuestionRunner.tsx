import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseInterviewError } from '../../api/errors';
import { finishInterview, submitInterviewAnswer } from '../../api/interviews';
import { useAuth } from '../../context/authContext';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis';
import type { InterviewDetail, InterviewQuestion } from '../../types/interview';
import {
  buildInterviewDraftKey,
  readInterviewDraft,
  removeInterviewDraft,
  writeInterviewDraft,
} from '../../utils/interviewDrafts';
import {
  VOICE_ERROR_LENGTH_LIMIT,
  readVoiceConsentAccepted,
  readVoiceModeEnabled,
  writeVoiceConsentAccepted,
  writeVoiceModeEnabled,
} from '../../utils/voiceSupport';
import { VoiceAnswerControls } from './VoiceAnswerControls';

const ANSWER_MIN_CHARS = 10;
const ANSWER_MAX_CHARS = 3000;

interface InterviewQuestionRunnerProps {
  session: InterviewDetail;
  onQuestionUpdated: (question: InterviewQuestion) => void;
  onConflictRefresh: () => void;
  onFinished: () => void;
}

function isQuestionDone(question: InterviewQuestion): boolean {
  return question.answered_at !== null || question.skipped;
}

function findNextPendingOrder(
  questions: InterviewQuestion[],
  afterOrder: number,
): number | null {
  const after = questions.find((q) => q.order > afterOrder && !isQuestionDone(q));
  if (after) return after.order;
  const anyPending = questions.find((q) => !isQuestionDone(q));
  return anyPending ? anyPending.order : null;
}

export function InterviewQuestionRunner({
  session,
  onQuestionUpdated,
  onConflictRefresh,
  onFinished,
}: InterviewQuestionRunnerProps) {
  const { user } = useAuth();
  const userId = user?.id ?? 0;
  const { questions } = session;

  const [activeOrder, setActiveOrder] = useState<number>(() => {
    const firstPending = questions.find((q) => !isQuestionDone(q));
    return firstPending?.order ?? questions[0]?.order ?? 1;
  });

  // Load drafts once from sessionStorage; server refreshes never overwrite them.
  const [draftsByOrder, setDraftsByOrder] = useState<Record<number, string>>(() => {
    const initial: Record<number, string> = {};
    if (!userId) return initial;
    for (const q of questions) {
      if (!isQuestionDone(q)) {
        const saved = readInterviewDraft(
          buildInterviewDraftKey(userId, session.id, q.order),
        );
        if (saved) {
          initial[q.order] = saved.slice(0, ANSWER_MAX_CHARS);
        }
      }
    }
    return initial;
  });

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirmingFinish, setIsConfirmingFinish] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [voiceMode, setVoiceMode] = useState<boolean>(() => readVoiceModeEnabled());
  const [consentAccepted, setConsentAccepted] = useState<boolean>(() =>
    readVoiceConsentAccepted(),
  );
  const [consentPending, setConsentPending] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);

  const activeOrderRef = useRef(activeOrder);
  const limitTimeoutRef = useRef<number | null>(null);
  const stopMicForLimitRef = useRef<() => void>(() => {});

  useEffect(() => {
    activeOrderRef.current = activeOrder;
  }, [activeOrder]);

  useEffect(() => {
    return () => {
      if (limitTimeoutRef.current !== null) {
        window.clearTimeout(limitTimeoutRef.current);
        limitTimeoutRef.current = null;
      }
    };
  }, []);

  const updateDraftForOrder = useCallback(
    (order: number, updater: (prev: string) => string) => {
      setDraftsByOrder((prev) => {
        const current = prev[order] ?? '';
        const capped = updater(current).slice(0, ANSWER_MAX_CHARS);
        if (userId) {
          writeInterviewDraft(
            buildInterviewDraftKey(userId, session.id, order),
            capped,
          );
        }
        return { ...prev, [order]: capped };
      });
    },
    [session.id, userId],
  );

  const handleFinalTranscript = useCallback(
    (rawChunk: string) => {
      const cleanChunk = rawChunk.trim();
      if (!cleanChunk) {
        return;
      }

      const targetOrder = activeOrderRef.current;
      updateDraftForOrder(targetOrder, (prev) => {
        if (prev.length >= ANSWER_MAX_CHARS) {
          if (limitTimeoutRef.current === null) {
            limitTimeoutRef.current = window.setTimeout(() => {
              limitTimeoutRef.current = null;
              stopMicForLimitRef.current();
            }, 0);
          }
          return prev;
        }

        const separator = prev.length > 0 && !/\s$/.test(prev) ? ' ' : '';
        const next = `${prev}${separator}${cleanChunk}`;
        if (next.length >= ANSWER_MAX_CHARS && limitTimeoutRef.current === null) {
          limitTimeoutRef.current = window.setTimeout(() => {
            limitTimeoutRef.current = null;
            stopMicForLimitRef.current();
          }, 0);
        }
        return next;
      });
    },
    [updateDraftForOrder],
  );

  const tts = useSpeechSynthesis();
  const speech = useSpeechRecognition({
    lang: 'en-IN',
    onFinalTranscript: handleFinalTranscript,
    onBeforeStart: tts.cancel,
  });

  useEffect(() => {
    stopMicForLimitRef.current = () => {
      speech.stop({ reasonMessage: VOICE_ERROR_LENGTH_LIMIT, flushInterim: false });
      setLimitNotice(VOICE_ERROR_LENGTH_LIMIT);
    };
  }, [speech]);

  const stopAllVoice = () => {
    if (limitTimeoutRef.current !== null) {
      window.clearTimeout(limitTimeoutRef.current);
      limitTimeoutRef.current = null;
    }
    speech.abort();
    tts.cancel();
    setConsentPending(false);
    setLimitNotice(null);
  };

  const activeQuestion =
    questions.find((q) => q.order === activeOrder) ?? questions[0] ?? null;

  const hasUnsavedDraft = questions.some(
    (q) => !isQuestionDone(q) && (draftsByOrder[q.order] ?? '').length > 0,
  );

  // Warn the user before leaving/reloading if there is any unsaved draft text.
  useEffect(() => {
    if (!hasUnsavedDraft) {
      return;
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedDraft]);

  if (!activeQuestion) {
    return (
      <section className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
        No questions are available for this session yet.
      </section>
    );
  }

  const completedCount = questions.filter((q) => isQuestionDone(q)).length;
  const answeredNonSkippedCount = questions.filter(
    (q) => !q.skipped && q.answer_text.trim().length > 0,
  ).length;
  const totalCount = questions.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const isActiveDone = isQuestionDone(activeQuestion);
  const currentDraft = draftsByOrder[activeQuestion.order] ?? '';
  const trimmedLen = currentDraft.trim().length;
  const isDraftValid = trimmedLen >= ANSWER_MIN_CHARS && trimmedLen <= ANSWER_MAX_CHARS;

  const handleDraftChange = (nextValue: string) => {
    updateDraftForOrder(activeQuestion.order, () => nextValue);
    if (nextValue.length < ANSWER_MAX_CHARS && limitNotice) {
      setLimitNotice(null);
    }
  };

  const handleToggleVoiceMode = (enabled: boolean) => {
    setVoiceMode(enabled);
    writeVoiceModeEnabled(enabled);
    if (!enabled) {
      speech.abort();
      setConsentPending(false);
      setLimitNotice(null);
    }
  };

  const startMicNow = () => {
    if (isSubmitting || isFinishing || tts.isSpeaking) {
      return;
    }
    if (currentDraft.length >= ANSWER_MAX_CHARS) {
      setLimitNotice(VOICE_ERROR_LENGTH_LIMIT);
      return;
    }
    setLimitNotice(null);
    tts.cancel();
    speech.start();
  };

  const handleStartMic = () => {
    if (isSubmitting || isFinishing || tts.isSpeaking) {
      return;
    }
    if (currentDraft.length >= ANSWER_MAX_CHARS) {
      setLimitNotice(VOICE_ERROR_LENGTH_LIMIT);
      return;
    }
    if (!consentAccepted) {
      setConsentPending(true);
      return;
    }
    startMicNow();
  };

  const handleAcceptConsent = () => {
    writeVoiceConsentAccepted();
    setConsentAccepted(true);
    setConsentPending(false);
    startMicNow();
  };

  const handleSpeakQuestion = () => {
    if (speech.isActive || isSubmitting || isFinishing) {
      return;
    }
    tts.speak(activeQuestion.text);
  };

  const clearDraftForOrder = (order: number) => {
    setDraftsByOrder((prev) => {
      if (!(order in prev)) return prev;
      const next = { ...prev };
      delete next[order];
      return next;
    });
    if (userId) {
      removeInterviewDraft(buildInterviewDraftKey(userId, session.id, order));
    }
  };

  const submitCurrent = async (skipped: boolean) => {
    if (isSubmitting || isFinishing || isActiveDone) return;
    if (!skipped && !isDraftValid) return;

    stopAllVoice();
    setError('');
    setIsSubmitting(true);

    try {
      const updated = await submitInterviewAnswer(session.id, {
        question_order: activeQuestion.order,
        answer_text: skipped ? '' : currentDraft.trim(),
        skipped,
      });
      clearDraftForOrder(activeQuestion.order);
      const updatedQuestions = questions.map((q) =>
        q.order === updated.order ? updated : q,
      );
      onQuestionUpdated(updated);
      const nextOrder = findNextPendingOrder(updatedQuestions, activeQuestion.order);
      if (nextOrder !== null) {
        setActiveOrder(nextOrder);
      }
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        clearDraftForOrder(activeQuestion.order);
        setError('This question has already been answered or skipped.');
        onConflictRefresh();
      } else {
        const parsed = parseInterviewError(err, 'answer');
        setError(parsed.fieldErrors.answer_text || parsed.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinishConfirm = async () => {
    if (isFinishing || isSubmitting || answeredNonSkippedCount === 0) return;

    stopAllVoice();
    setError('');
    setIsFinishing(true);
    try {
      await finishInterview(session.id);
      for (const q of questions) {
        if (!isQuestionDone(q)) {
          clearDraftForOrder(q.order);
        }
      }
      setIsConfirmingFinish(false);
      onFinished();
    } catch (err) {
      const parsed = parseInterviewError(err, 'finish');
      setError(parsed.message);
      setIsConfirmingFinish(false);
    } finally {
      setIsFinishing(false);
    }
  };

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-slate-900">
            Question {activeQuestion.order} of {totalCount}
          </span>
          <span className="text-xs text-slate-500">
            {completedCount} of {totalCount} completed
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Interview progress"
          aria-valuenow={completedCount}
          aria-valuemin={0}
          aria-valuemax={totalCount}
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200"
        >
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <nav
          aria-label="Questions navigator"
          className="mt-4 flex flex-wrap items-center gap-2"
        >
          {questions.map((q) => {
            const isActive = q.order === activeQuestion.order;
            const answered = !q.skipped && q.answered_at !== null;
            let chipClasses =
              'border-slate-300 bg-white text-slate-700 hover:bg-slate-50';
            let stateLabel = 'Pending';

            if (answered) {
              chipClasses = 'border-emerald-300 bg-emerald-50 text-emerald-800';
              stateLabel = 'Answered';
            } else if (q.skipped) {
              chipClasses = 'border-slate-300 bg-slate-100 text-slate-500';
              stateLabel = 'Skipped';
            }

            if (isActive) {
              chipClasses = `${chipClasses} ring-2 ring-indigo-500 ring-offset-1 font-semibold`;
            }

            return (
              <button
                key={q.order}
                type="button"
                onClick={() => {
                  if (q.order !== activeQuestion.order) {
                    stopAllVoice();
                  }
                  setError('');
                  setActiveOrder(q.order);
                }}
                aria-label={`Question ${q.order} (${stateLabel})`}
                aria-current={isActive ? 'step' : undefined}
                className={`inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2.5 text-xs transition focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer ${chipClasses}`}
              >
                {q.order}
              </button>
            );
          })}
        </nav>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
            Question {activeQuestion.order}
          </span>
          {isActiveDone && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                activeQuestion.skipped
                  ? 'border-slate-300 bg-slate-100 text-slate-600'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              {activeQuestion.skipped ? 'Skipped' : 'Answered'}
            </span>
          )}
        </div>

        <h2 className="mt-2 whitespace-pre-wrap text-lg font-semibold leading-7 text-slate-900 sm:text-xl">
          {activeQuestion.text}
        </h2>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {isActiveDone ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {activeQuestion.skipped ? 'Question skipped' : 'Your submitted answer'}
            </p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {activeQuestion.skipped
                ? 'You skipped this question.'
                : activeQuestion.answer_text}
            </p>
          </div>
        ) : (
          <div className="mt-6">
            <VoiceAnswerControls
              voiceMode={voiceMode}
              onToggleVoiceMode={handleToggleVoiceMode}
              isSupported={speech.isSupported}
              speechStatus={speech.status}
              speechError={speech.errorMessage}
              limitNotice={limitNotice}
              interimTranscript={speech.interimTranscript}
              showCaptions={showCaptions}
              onToggleCaptions={() => setShowCaptions((prev) => !prev)}
              onStartMic={handleStartMic}
              onStopMic={() => speech.stop()}
              ttsSupported={tts.isSupported}
              ttsHasVoice={tts.hasVoice}
              isSpeaking={tts.isSpeaking}
              onSpeakQuestion={handleSpeakQuestion}
              onStopSpeaking={tts.cancel}
              disabled={isSubmitting || isFinishing}
              consentPending={consentPending}
              onAcceptConsent={handleAcceptConsent}
              onDismissConsent={() => setConsentPending(false)}
            />

            <label
              htmlFor="interview-answer"
              className="block text-sm font-medium text-slate-700"
            >
              Your answer
            </label>
            <textarea
              id="interview-answer"
              rows={7}
              maxLength={ANSWER_MAX_CHARS}
              disabled={isSubmitting || isFinishing}
              value={currentDraft}
              onChange={(event) => handleDraftChange(event.target.value)}
              placeholder="Write your response clearly as you would explain it in an interview..."
              className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm leading-6 text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50"
            />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={
                  trimmedLen === 0
                    ? 'text-slate-500'
                    : isDraftValid
                      ? 'text-emerald-700'
                      : 'text-red-600'
                }
              >
                {trimmedLen === 0
                  ? `Enter at least ${ANSWER_MIN_CHARS} characters.`
                  : trimmedLen < ANSWER_MIN_CHARS
                    ? `${ANSWER_MIN_CHARS - trimmedLen} more characters needed.`
                    : 'Length looks good.'}
              </span>
              <span className="text-slate-500">
                {trimmedLen} / {ANSWER_MAX_CHARS}
              </span>
            </div>

            {speech.isActive && (
              <p className="mt-3 text-xs font-medium text-amber-800">
                Stop the microphone before submitting.
              </p>
            )}

            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                disabled={isSubmitting || isFinishing || speech.isActive}
                onClick={() => void submitCurrent(true)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                Skip this question
              </button>
              <button
                type="button"
                disabled={
                  !isDraftValid || isSubmitting || isFinishing || speech.isActive
                }
                onClick={() => void submitCurrent(false)}
                className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Submitting...' : 'Submit answer'}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Ready to get your feedback?
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Answer at least 1 question before finishing. {answeredNonSkippedCount}{' '}
              answered so far.
            </p>
          </div>

          {!isConfirmingFinish ? (
            <button
              type="button"
              disabled={answeredNonSkippedCount === 0 || isSubmitting || isFinishing}
              onClick={() => {
                stopAllVoice();
                setIsConfirmingFinish(true);
              }}
              className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Finish interview
            </button>
          ) : (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 sm:items-end">
              <p className="text-xs leading-5 text-indigo-900">
                Unanswered questions will be marked as skipped.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isFinishing}
                  onClick={() => setIsConfirmingFinish(false)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isFinishing}
                  onClick={() => void handleFinishConfirm()}
                  className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {isFinishing ? 'Submitting...' : 'Confirm finish'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
