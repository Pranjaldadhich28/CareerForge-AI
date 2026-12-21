import { useCallback, useEffect, useRef, useState } from 'react';
import {
  VOICE_ERROR_DEVICE_MISSING,
  VOICE_ERROR_GENERIC,
  VOICE_ERROR_NETWORK,
  VOICE_ERROR_PERMISSION_DENIED,
  VOICE_ERROR_STOPPED_IDLE,
  VOICE_ERROR_UNSUPPORTED,
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
} from '../utils/voiceSupport';
import type {
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionEventLike,
  SpeechRecognitionLike,
} from '../utils/voiceSupport';

export type VoiceInputStatus =
  | 'idle'
  | 'requesting_permission'
  | 'listening'
  | 'stopping'
  | 'stopped_idle'
  | 'permission_denied'
  | 'device_missing'
  | 'network_error'
  | 'unsupported';

export interface VoiceInputController {
  status: VoiceInputStatus;
  isSupported: boolean;
  isActive: boolean;
  interimTranscript: string;
  errorMessage: string | null;
  start: () => void;
  stop: (options?: { reasonMessage?: string; flushInterim?: boolean }) => void;
  abort: () => void;
}

interface UseSpeechRecognitionOptions {
  lang?: string;
  onFinalTranscript: (transcript: string) => void;
  onBeforeStart?: () => void;
}

const MAX_CONSECUTIVE_EMPTY_RESTARTS = 3;
const RESTART_DELAY_MS = 250;
const STOP_FLUSH_TIMEOUT_MS = 800;

export function useSpeechRecognition({
  lang = 'en-IN',
  onFinalTranscript,
  onBeforeStart,
}: UseSpeechRecognitionOptions): VoiceInputController {
  const [isSupported] = useState<boolean>(() => isSpeechRecognitionSupported());
  const [status, setStatus] = useState<VoiceInputStatus>(() =>
    isSpeechRecognitionSupported() ? 'idle' : 'unsupported',
  );
  const [interimTranscript, setInterimTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    isSpeechRecognitionSupported() ? null : VOICE_ERROR_UNSUPPORTED,
  );

  const runIdRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const stopFlushTimerRef = useRef<number | null>(null);
  const shouldAutoRestartRef = useRef(false);
  const isStoppingRef = useRef(false);
  const shouldFlushOnStopRef = useRef(true);
  const pendingStopReasonRef = useRef<string | undefined>(undefined);
  const latestInterimRef = useRef('');
  const hadSpeechInAttemptRef = useRef(false);
  const consecutiveEmptyRestartsRef = useRef(0);

  const onFinalTranscriptRef = useRef(onFinalTranscript);
  const onBeforeStartRef = useRef(onBeforeStart);
  const langRef = useRef(lang);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    onBeforeStartRef.current = onBeforeStart;
  }, [onBeforeStart]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const clearStopFlushTimer = useCallback(() => {
    if (stopFlushTimerRef.current !== null) {
      window.clearTimeout(stopFlushTimerRef.current);
      stopFlushTimerRef.current = null;
    }
  }, []);

  const flushLatestInterim = useCallback(() => {
    const leftover = latestInterimRef.current.trim();
    latestInterimRef.current = '';
    if (leftover) {
      onFinalTranscriptRef.current(leftover);
    }
  }, []);

  const detachAndStopRecognition = useCallback((mode: 'stop' | 'abort') => {
    const instance = recognitionRef.current;
    if (!instance) {
      return;
    }
    recognitionRef.current = null;
    instance.onstart = null;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
    try {
      if (mode === 'abort') {
        instance.abort();
      } else {
        instance.stop();
      }
    } catch {
      // Ignore already-stopped recognition instances.
    }
  }, []);

  const finalizeStop = useCallback(
    (expectedRunId?: number) => {
      if (expectedRunId !== undefined && expectedRunId !== runIdRef.current) {
        return;
      }
      if (!isStoppingRef.current) {
        return;
      }

      const shouldFlush = shouldFlushOnStopRef.current;
      const reasonMessage = pendingStopReasonRef.current;

      isStoppingRef.current = false;
      shouldFlushOnStopRef.current = true;
      pendingStopReasonRef.current = undefined;
      shouldAutoRestartRef.current = false;
      runIdRef.current += 1;

      clearRestartTimer();
      clearStopFlushTimer();
      detachAndStopRecognition('abort');
      setInterimTranscript('');

      if (shouldFlush) {
        flushLatestInterim();
      } else {
        latestInterimRef.current = '';
      }

      if (!isSupported) {
        setStatus('unsupported');
        setErrorMessage(VOICE_ERROR_UNSUPPORTED);
        return;
      }
      if (reasonMessage) {
        setStatus('stopped_idle');
        setErrorMessage(reasonMessage);
      } else {
        setStatus('idle');
        setErrorMessage(null);
      }
    },
    [
      clearRestartTimer,
      clearStopFlushTimer,
      detachAndStopRecognition,
      flushLatestInterim,
      isSupported,
    ],
  );

  const launchAttemptRef = useRef<(activeRunId: number) => void>(() => {});

  useEffect(() => {
    launchAttemptRef.current = (activeRunId: number) => {
      const RecognitionCtor = getSpeechRecognitionConstructor();
      if (!RecognitionCtor) {
        shouldAutoRestartRef.current = false;
        isStoppingRef.current = false;
        clearStopFlushTimer();
        setStatus('unsupported');
        setErrorMessage(VOICE_ERROR_UNSUPPORTED);
        return;
      }

      if (activeRunId !== runIdRef.current) {
        return;
      }

      detachAndStopRecognition('abort');
      hadSpeechInAttemptRef.current = false;
      latestInterimRef.current = '';

      const recognition = new RecognitionCtor();
      recognition.lang = langRef.current;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognitionRef.current = recognition;

      recognition.onstart = () => {
        if (activeRunId !== runIdRef.current || isStoppingRef.current) {
          return;
        }
        setStatus('listening');
        setErrorMessage(null);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        if (activeRunId !== runIdRef.current) {
          return;
        }

        let interim = '';
        const finalChunks: string[] = [];

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript ?? '';
          if (!text) {
            continue;
          }
          if (result.isFinal) {
            const trimmed = text.trim();
            if (trimmed) {
              finalChunks.push(trimmed);
            }
          } else {
            interim += text;
          }
        }

        const trimmedInterim = interim.trim();
        if (trimmedInterim || finalChunks.length > 0) {
          hadSpeechInAttemptRef.current = true;
          consecutiveEmptyRestartsRef.current = 0;
        }

        if (finalChunks.length > 0) {
          // Clear interim whenever a final result arrives to avoid duplicate append.
          latestInterimRef.current = '';
          setInterimTranscript('');
          onFinalTranscriptRef.current(finalChunks.join(' '));
        } else {
          latestInterimRef.current = trimmedInterim;
          setInterimTranscript(trimmedInterim);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (activeRunId !== runIdRef.current) {
          return;
        }

        if (event.error === 'no-speech') {
          return;
        }

        if (event.error === 'aborted') {
          if (isStoppingRef.current) {
            finalizeStop(activeRunId);
            return;
          }
          if (shouldAutoRestartRef.current) {
            shouldAutoRestartRef.current = false;
            clearRestartTimer();
            clearStopFlushTimer();
            latestInterimRef.current = '';
            setInterimTranscript('');
            setStatus('idle');
            setErrorMessage(VOICE_ERROR_GENERIC);
          }
          return;
        }

        shouldAutoRestartRef.current = false;
        isStoppingRef.current = false;
        pendingStopReasonRef.current = undefined;
        shouldFlushOnStopRef.current = true;
        clearRestartTimer();
        clearStopFlushTimer();
        latestInterimRef.current = '';
        setInterimTranscript('');

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setStatus('permission_denied');
          setErrorMessage(VOICE_ERROR_PERMISSION_DENIED);
          return;
        }

        if (event.error === 'audio-capture') {
          setStatus('device_missing');
          setErrorMessage(VOICE_ERROR_DEVICE_MISSING);
          return;
        }

        if (event.error === 'network') {
          setStatus('network_error');
          setErrorMessage(VOICE_ERROR_NETWORK);
          return;
        }

        setStatus('idle');
        setErrorMessage(VOICE_ERROR_GENERIC);
      };

      recognition.onend = () => {
        if (activeRunId !== runIdRef.current) {
          return;
        }

        if (isStoppingRef.current) {
          finalizeStop(activeRunId);
          return;
        }

        recognitionRef.current = null;
        setInterimTranscript('');

        if (!shouldAutoRestartRef.current) {
          latestInterimRef.current = '';
          return;
        }

        // Preserve any trailing interim text when Chrome ends without sending isFinal.
        flushLatestInterim();

        if (!hadSpeechInAttemptRef.current) {
          consecutiveEmptyRestartsRef.current += 1;
          if (consecutiveEmptyRestartsRef.current >= MAX_CONSECUTIVE_EMPTY_RESTARTS) {
            shouldAutoRestartRef.current = false;
            clearRestartTimer();
            setStatus('stopped_idle');
            setErrorMessage(VOICE_ERROR_STOPPED_IDLE);
            return;
          }
        } else {
          consecutiveEmptyRestartsRef.current = 0;
        }

        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          if (activeRunId !== runIdRef.current || !shouldAutoRestartRef.current) {
            return;
          }
          launchAttemptRef.current(activeRunId);
        }, RESTART_DELAY_MS);
      };

      try {
        recognition.start();
      } catch {
        if (activeRunId !== runIdRef.current) {
          return;
        }
        shouldAutoRestartRef.current = false;
        isStoppingRef.current = false;
        pendingStopReasonRef.current = undefined;
        shouldFlushOnStopRef.current = true;
        clearRestartTimer();
        clearStopFlushTimer();
        latestInterimRef.current = '';
        detachAndStopRecognition('abort');
        setStatus('idle');
        setErrorMessage(VOICE_ERROR_GENERIC);
      }
    };
  }, [
    clearRestartTimer,
    clearStopFlushTimer,
    detachAndStopRecognition,
    finalizeStop,
    flushLatestInterim,
  ]);

  const start = useCallback(() => {
    if (!isSupported) {
      setStatus('unsupported');
      setErrorMessage(VOICE_ERROR_UNSUPPORTED);
      return;
    }

    onBeforeStartRef.current?.();
    clearRestartTimer();
    clearStopFlushTimer();
    isStoppingRef.current = false;
    pendingStopReasonRef.current = undefined;
    shouldFlushOnStopRef.current = true;
    latestInterimRef.current = '';

    runIdRef.current += 1;
    const activeRunId = runIdRef.current;

    shouldAutoRestartRef.current = true;
    consecutiveEmptyRestartsRef.current = 0;
    hadSpeechInAttemptRef.current = false;
    setInterimTranscript('');
    setErrorMessage(null);
    setStatus('requesting_permission');

    launchAttemptRef.current(activeRunId);
  }, [clearRestartTimer, clearStopFlushTimer, isSupported]);

  const stop = useCallback(
    (options?: { reasonMessage?: string; flushInterim?: boolean }) => {
      if (!isSupported) {
        clearRestartTimer();
        clearStopFlushTimer();
        isStoppingRef.current = false;
        latestInterimRef.current = '';
        setStatus('unsupported');
        setErrorMessage(VOICE_ERROR_UNSUPPORTED);
        return;
      }

      if (isStoppingRef.current) {
        return;
      }

      shouldAutoRestartRef.current = false;
      clearRestartTimer();
      clearStopFlushTimer();

      isStoppingRef.current = true;
      shouldFlushOnStopRef.current = options?.flushInterim ?? true;
      pendingStopReasonRef.current = options?.reasonMessage;

      const activeRunId = runIdRef.current;
      const instance = recognitionRef.current;

      if (!instance) {
        finalizeStop(activeRunId);
        return;
      }

      setStatus('stopping');
      setErrorMessage(null);

      // Keep listeners attached so Chrome's flushed final onresult arrives before onend.
      stopFlushTimerRef.current = window.setTimeout(() => {
        stopFlushTimerRef.current = null;
        finalizeStop(activeRunId);
      }, STOP_FLUSH_TIMEOUT_MS);

      try {
        instance.stop();
      } catch {
        finalizeStop(activeRunId);
      }
    },
    [clearRestartTimer, clearStopFlushTimer, finalizeStop, isSupported],
  );

  const abort = useCallback(() => {
    runIdRef.current += 1;
    shouldAutoRestartRef.current = false;
    isStoppingRef.current = false;
    pendingStopReasonRef.current = undefined;
    shouldFlushOnStopRef.current = true;
    latestInterimRef.current = '';
    clearRestartTimer();
    clearStopFlushTimer();
    detachAndStopRecognition('abort');
    setInterimTranscript('');
    setStatus(isSupported ? 'idle' : 'unsupported');
    setErrorMessage(isSupported ? null : VOICE_ERROR_UNSUPPORTED);
  }, [clearRestartTimer, clearStopFlushTimer, detachAndStopRecognition, isSupported]);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      shouldAutoRestartRef.current = false;
      isStoppingRef.current = false;
      pendingStopReasonRef.current = undefined;
      shouldFlushOnStopRef.current = true;
      latestInterimRef.current = '';
      clearRestartTimer();
      clearStopFlushTimer();
      detachAndStopRecognition('abort');
    };
  }, [clearRestartTimer, clearStopFlushTimer, detachAndStopRecognition]);

  return {
    status,
    isSupported,
    isActive:
      status === 'requesting_permission' ||
      status === 'listening' ||
      status === 'stopping',
    interimTranscript,
    errorMessage,
    start,
    stop,
    abort,
  };
}
