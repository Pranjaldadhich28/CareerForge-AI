export const VOICE_CONSENT_KEY = 'careerforge_voice_consent_accepted';
export const VOICE_MODE_KEY = 'careerforge_voice_mode_enabled';

export const VOICE_CONSENT_TEXT =
  'In Chrome, voice recognition sends audio to Google servers to convert speech to text. Audio is not stored by CareerForge AI; only the final transcript you submit is saved.';

export const VOICE_ERROR_UNSUPPORTED =
  "Voice input isn't supported in this browser. Please use Chrome or type your answer.";
export const VOICE_ERROR_PERMISSION_DENIED =
  'Microphone permission was denied. Allow microphone access in your browser settings or type your answer.';
export const VOICE_ERROR_DEVICE_MISSING =
  'No microphone was detected. Connect a microphone or type your answer.';
export const VOICE_ERROR_NETWORK =
  "Voice input couldn't reach the speech service. Check your internet connection, use Chrome, or type your answer.";
export const VOICE_ERROR_STOPPED_IDLE = 'Microphone stopped, press Start to continue.';
export const VOICE_ERROR_LENGTH_LIMIT = 'Answer length limit reached.';
export const VOICE_ERROR_GENERIC =
  'Voice input stopped unexpectedly. Press Start to try again or type your answer.';

export interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionConstructorLike = new () => SpeechRecognitionLike;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionConstructorLike;
  webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithSpeechRecognition;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function cancelSpeechSynthesis(): void {
  if (!isSpeechSynthesisSupported()) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech synthesis errors safely.
  }
}

export function pickPreferredVoice(
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  if (voices.length === 0) {
    return null;
  }

  const normalized = voices.map((voice) => ({
    voice,
    lang: voice.lang.toLowerCase().replace('_', '-'),
  }));

  const preferredOrder = ['en-in', 'en-gb', 'en-us'];
  for (const target of preferredOrder) {
    const exact = normalized.find((item) => item.lang === target);
    if (exact) {
      return exact.voice;
    }
    const prefix = normalized.find((item) => item.lang.startsWith(`${target}-`));
    if (prefix) {
      return prefix.voice;
    }
  }

  const anyEnglish = normalized.find(
    (item) => item.lang === 'en' || item.lang.startsWith('en-'),
  );
  return anyEnglish ? anyEnglish.voice : null;
}

export function readVoiceConsentAccepted(): boolean {
  try {
    return window.localStorage.getItem(VOICE_CONSENT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeVoiceConsentAccepted(): void {
  try {
    window.localStorage.setItem(VOICE_CONSENT_KEY, 'true');
  } catch {
    // If storage is blocked, the notice will simply show again next time.
  }
}

export function readVoiceModeEnabled(): boolean {
  try {
    return window.localStorage.getItem(VOICE_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeVoiceModeEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(VOICE_MODE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore blocked-storage errors so mode switching keeps working.
  }
}
