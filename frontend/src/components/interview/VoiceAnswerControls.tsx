import type { VoiceInputStatus } from '../../hooks/useSpeechRecognition';
import { VOICE_CONSENT_TEXT, VOICE_ERROR_UNSUPPORTED } from '../../utils/voiceSupport';

interface VoiceAnswerControlsProps {
  voiceMode: boolean;
  onToggleVoiceMode: (enabled: boolean) => void;
  isSupported: boolean;
  speechStatus: VoiceInputStatus;
  speechError: string | null;
  limitNotice: string | null;
  interimTranscript: string;
  showCaptions: boolean;
  onToggleCaptions: () => void;
  onStartMic: () => void;
  onStopMic: () => void;
  ttsSupported: boolean;
  ttsHasVoice: boolean;
  isSpeaking: boolean;
  onSpeakQuestion: () => void;
  onStopSpeaking: () => void;
  disabled: boolean;
  consentPending: boolean;
  onAcceptConsent: () => void;
  onDismissConsent: () => void;
}

export function VoiceAnswerControls({
  voiceMode,
  onToggleVoiceMode,
  isSupported,
  speechStatus,
  speechError,
  limitNotice,
  interimTranscript,
  showCaptions,
  onToggleCaptions,
  onStartMic,
  onStopMic,
  ttsSupported,
  ttsHasVoice,
  isSpeaking,
  onSpeakQuestion,
  onStopSpeaking,
  disabled,
  consentPending,
  onAcceptConsent,
  onDismissConsent,
}: VoiceAnswerControlsProps) {
  const isStopping = speechStatus === 'stopping';
  const isMicActive =
    speechStatus === 'requesting_permission' || speechStatus === 'listening';
  const isMicBusy = isMicActive || isStopping;

  let liveStatusText = '';
  if (speechStatus === 'requesting_permission') {
    liveStatusText = 'Requesting microphone permission...';
  } else if (speechStatus === 'listening') {
    liveStatusText = 'Listening... speak your answer.';
  } else if (isStopping) {
    liveStatusText = 'Finishing...';
  } else if (isSpeaking) {
    liveStatusText = 'Reading question aloud...';
  }

  const activeError = speechError || limitNotice;
  const politeAnnouncement = activeError || liveStatusText;

  return (
    <div className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Answer input mode"
          className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5"
        >
          <button
            type="button"
            aria-pressed={!voiceMode}
            onClick={() => onToggleVoiceMode(false)}
            className={`rounded-md px-3 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer ${
              !voiceMode
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Text
          </button>
          <button
            type="button"
            aria-pressed={voiceMode}
            onClick={() => onToggleVoiceMode(true)}
            className={`rounded-md px-3 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer ${
              voiceMode
                ? 'bg-indigo-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Voice
          </button>
        </div>

        {ttsSupported && (
          <div className="flex items-center gap-2">
            {isSpeaking ? (
              <button
                type="button"
                aria-label="Stop reading question"
                onClick={onStopSpeaking}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                Stop audio
              </button>
            ) : (
              <button
                type="button"
                aria-label="Repeat question"
                disabled={disabled || isMicBusy || !ttsHasVoice}
                title={
                  !ttsHasVoice
                    ? 'No speech voice is available in this browser.'
                    : isMicBusy
                      ? 'Stop the microphone before playing the question.'
                      : 'Read this question aloud'
                }
                onClick={onSpeakQuestion}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                Repeat question
              </button>
            )}
          </div>
        )}
      </div>

      {voiceMode && (
        <div className="space-y-3 border-t border-slate-200 pt-3">
          {!isSupported ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
              {VOICE_ERROR_UNSUPPORTED}
            </p>
          ) : (
            <>
              {consentPending && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs leading-5 text-indigo-950">
                  <p>{VOICE_CONSENT_TEXT}</p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onAcceptConsent}
                      className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      Got it
                    </button>
                    <button
                      type="button"
                      onClick={onDismissConsent}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  aria-label={
                    isStopping
                      ? 'Finishing'
                      : isMicActive
                        ? 'Stop speaking'
                        : 'Start speaking'
                  }
                  disabled={disabled || isStopping || (!isMicActive && isSpeaking)}
                  onClick={isMicActive ? onStopMic : onStartMic}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer ${
                    isMicActive
                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                      : isStopping
                        ? 'bg-slate-600 text-white'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  {isMicActive && (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 animate-pulse rounded-full bg-white"
                    />
                  )}
                  {isStopping
                    ? 'Finishing...'
                    : isMicActive
                      ? 'Stop speaking'
                      : 'Start speaking'}
                </button>

                <button
                  type="button"
                  aria-pressed={showCaptions}
                  onClick={onToggleCaptions}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  {showCaptions ? 'Hide captions' : 'Show captions'}
                </button>

                {speechStatus === 'listening' && (
                  <span className="text-xs font-medium text-rose-700">
                    Microphone active
                  </span>
                )}
                {isStopping && (
                  <span className="text-xs font-medium text-slate-600">
                    Finishing...
                  </span>
                )}
              </div>

              {showCaptions && (isMicBusy || interimTranscript) && (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    Live captions
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs italic leading-5 text-slate-500">
                    {interimTranscript ||
                      (isStopping ? 'Finishing...' : 'Listening... speak your answer.')}
                  </p>
                </div>
              )}

              <p className="text-[11px] leading-4 text-slate-500">
                Finalized speech appends to your answer box. Review and edit it before
                submitting.
              </p>
            </>
          )}
        </div>
      )}

      <div aria-live="polite" aria-atomic="true" className="min-h-0">
        {limitNotice ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {limitNotice}
          </p>
        ) : speechError && isSupported ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {speechError}
          </p>
        ) : (
          politeAnnouncement && <span className="sr-only">{politeAnnouncement}</span>
        )}
      </div>
    </div>
  );
}
