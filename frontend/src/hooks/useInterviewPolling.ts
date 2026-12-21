import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseInterviewError } from '../api/errors';
import { getInterview } from '../api/interviews';
import type { InterviewDetail } from '../types/interview';

const POLL_INTERVALS_MS = [2000, 3000, 5000] as const;
const MAX_POLL_DURATION_MS = 11 * 60 * 1000;
const MAX_CONSECUTIVE_ERRORS = 3;

function shouldPollStatus(status: InterviewDetail['status']): boolean {
  return status === 'generating' || status === 'evaluating';
}

export interface UseInterviewPollingResult {
  session: InterviewDetail | null;
  setSession: React.Dispatch<React.SetStateAction<InterviewDetail | null>>;
  isLoading: boolean;
  error: string;
  pollWarning: string;
  hasTimedOut: boolean;
  isChecking: boolean;
  checkAgain: () => void;
  resumePolling: () => void;
  stopPolling: () => void;
}

export function useInterviewPolling(
  rawId: string | undefined,
): UseInterviewPollingResult {
  const parsedId = Number(rawId);
  const hasInvalidId = !rawId || !Number.isInteger(parsedId) || parsedId <= 0;

  const [session, setSession] = useState<InterviewDetail | null>(null);
  const [isLoading, setIsLoading] = useState(!hasInvalidId);
  const [error, setError] = useState(hasInvalidId ? 'Interview not found.' : '');
  const [pollWarning, setPollWarning] = useState('');
  const [hasTimedOut, setHasTimedOut] = useState(false);
  const [isChecking, setIsChecking] = useState(false);

  const activeRunRef = useRef(0);
  const timeoutRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const stoppedRef = useRef(false);
  const pollIndexRef = useRef(0);
  const consecutiveErrorsRef = useRef(0);
  const startedAtRef = useRef(0);
  const lastStatusRef = useRef<InterviewDetail['status'] | null>(null);

  const clearScheduledTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const stopPolling = useCallback(() => {
    stoppedRef.current = true;
    activeRunRef.current += 1;
    clearScheduledTimer();
  }, [clearScheduledTimer]);

  const runPollRef = useRef<(runId: number) => void>(() => {});

  const scheduleNext = useCallback(
    (runId: number) => {
      if (stoppedRef.current || runId !== activeRunRef.current) return;
      if (document.visibilityState === 'hidden') return;

      if (Date.now() - startedAtRef.current >= MAX_POLL_DURATION_MS) {
        clearScheduledTimer();
        setHasTimedOut(true);
        return;
      }

      const idx = Math.min(pollIndexRef.current, POLL_INTERVALS_MS.length - 1);
      const delay = POLL_INTERVALS_MS[idx];
      pollIndexRef.current += 1;

      clearScheduledTimer();
      timeoutRef.current = window.setTimeout(() => {
        timeoutRef.current = null;
        runPollRef.current(runId);
      }, delay);
    },
    [clearScheduledTimer],
  );

  const executePoll = useCallback(
    async (runId: number, targetId: number, isInitial: boolean) => {
      if (stoppedRef.current || runId !== activeRunRef.current) return;
      if (inFlightRef.current) return;

      if (!isInitial && Date.now() - startedAtRef.current >= MAX_POLL_DURATION_MS) {
        setHasTimedOut(true);
        return;
      }

      inFlightRef.current = true;
      setIsChecking(true);

      try {
        const data = await getInterview(targetId);
        if (stoppedRef.current || runId !== activeRunRef.current) return;

        consecutiveErrorsRef.current = 0;
        lastStatusRef.current = data.status;
        setSession(data);
        setError('');
        setPollWarning('');
        setHasTimedOut(false);

        if (shouldPollStatus(data.status)) {
          scheduleNext(runId);
        } else {
          clearScheduledTimer();
        }
      } catch (err) {
        if (stoppedRef.current || runId !== activeRunRef.current) return;

        const statusCode = axios.isAxiosError(err) ? err.response?.status : undefined;

        if (statusCode === 404) {
          stopPolling();
          setSession(null);
          setError('Interview not found.');
          setIsLoading(false);
          setIsChecking(false);
          return;
        }

        if (statusCode === 401) {
          stopPolling();
          setIsLoading(false);
          setIsChecking(false);
          return;
        }

        if (isInitial && lastStatusRef.current === null) {
          const parsed = parseInterviewError(err, 'session');
          setError(parsed.message);
          stopPolling();
          setIsLoading(false);
          setIsChecking(false);
          return;
        }

        consecutiveErrorsRef.current += 1;
        if (consecutiveErrorsRef.current >= MAX_CONSECUTIVE_ERRORS) {
          clearScheduledTimer();
          setPollWarning(
            'Unable to refresh interview status right now. Please check your connection and try again.',
          );
          return;
        }

        scheduleNext(runId);
      } finally {
        inFlightRef.current = false;
        if (runId === activeRunRef.current) {
          setIsLoading(false);
          setIsChecking(false);
        }
      }
    },
    [clearScheduledTimer, scheduleNext, stopPolling],
  );

  useEffect(() => {
    runPollRef.current = (runId: number) => {
      if (!hasInvalidId) {
        void executePoll(runId, parsedId, false);
      }
    };
  }, [executePoll, hasInvalidId, parsedId]);

  useEffect(() => {
    if (hasInvalidId) {
      stopPolling();
      return;
    }

    const runId = activeRunRef.current + 1;
    activeRunRef.current = runId;
    stoppedRef.current = false;
    inFlightRef.current = false;
    pollIndexRef.current = 0;
    consecutiveErrorsRef.current = 0;
    lastStatusRef.current = null;
    startedAtRef.current = Date.now();

    const handleVisibilityChange = () => {
      if (stoppedRef.current || runId !== activeRunRef.current) return;
      if (document.visibilityState === 'hidden') {
        clearScheduledTimer();
        return;
      }

      if (
        lastStatusRef.current !== null &&
        shouldPollStatus(lastStatusRef.current) &&
        consecutiveErrorsRef.current < MAX_CONSECUTIVE_ERRORS
      ) {
        clearScheduledTimer();
        void executePoll(runId, parsedId, false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    void executePoll(runId, parsedId, true);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (activeRunRef.current === runId) {
        activeRunRef.current += 1;
      }
      stoppedRef.current = true;
      clearScheduledTimer();
    };
  }, [clearScheduledTimer, executePoll, hasInvalidId, parsedId, stopPolling]);

  const checkAgain = useCallback(() => {
    if (hasInvalidId || inFlightRef.current) return;

    const runId = activeRunRef.current + 1;
    activeRunRef.current = runId;
    stoppedRef.current = false;
    pollIndexRef.current = 0;
    consecutiveErrorsRef.current = 0;
    startedAtRef.current = Date.now();
    setPollWarning('');
    setHasTimedOut(false);
    clearScheduledTimer();

    void executePoll(runId, parsedId, lastStatusRef.current === null);
  }, [clearScheduledTimer, executePoll, hasInvalidId, parsedId]);

  const resumePolling = useCallback(() => {
    if (hasInvalidId) return;

    const runId = activeRunRef.current + 1;
    activeRunRef.current = runId;
    stoppedRef.current = false;
    inFlightRef.current = false;
    pollIndexRef.current = 0;
    consecutiveErrorsRef.current = 0;
    lastStatusRef.current = 'evaluating';
    startedAtRef.current = Date.now();
    setPollWarning('');
    setHasTimedOut(false);
    clearScheduledTimer();

    scheduleNext(runId);
  }, [clearScheduledTimer, hasInvalidId, scheduleNext]);

  return {
    session,
    setSession,
    isLoading,
    error,
    pollWarning,
    hasTimedOut,
    isChecking,
    checkAgain,
    resumePolling,
    stopPolling,
  };
}
