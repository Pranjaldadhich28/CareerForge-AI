import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelSpeechSynthesis,
  isSpeechSynthesisSupported,
  pickPreferredVoice,
} from '../utils/voiceSupport';

export interface SpeechSynthesisController {
  isSupported: boolean;
  hasVoice: boolean;
  isSpeaking: boolean;
  speak: (text: string) => void;
  cancel: () => void;
}

function getCurrentPreferredVoice(): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported()) {
    return null;
  }
  try {
    return pickPreferredVoice(window.speechSynthesis.getVoices());
  } catch {
    return null;
  }
}

export function useSpeechSynthesis(): SpeechSynthesisController {
  const [isSupported] = useState<boolean>(() => isSpeechSynthesisSupported());
  const [selectedVoice, setSelectedVoice] = useState<SpeechSynthesisVoice | null>(() =>
    getCurrentPreferredVoice(),
  );
  const [isSpeaking, setIsSpeaking] = useState(false);

  const speakRunIdRef = useRef(0);

  useEffect(() => {
    if (!isSupported) {
      return;
    }

    const handleVoicesChanged = () => {
      setSelectedVoice(getCurrentPreferredVoice());
    };

    try {
      window.speechSynthesis.addEventListener('voiceschanged', handleVoicesChanged);
    } catch {
      return;
    }

    return () => {
      try {
        window.speechSynthesis.removeEventListener(
          'voiceschanged',
          handleVoicesChanged,
        );
      } catch {
        // Ignore browser listener cleanup errors.
      }
    };
  }, [isSupported]);

  const cancel = useCallback(() => {
    speakRunIdRef.current += 1;
    cancelSpeechSynthesis();
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!isSupported || !trimmed) {
        return;
      }

      const voice = selectedVoice ?? getCurrentPreferredVoice();
      if (!voice) {
        return;
      }

      speakRunIdRef.current += 1;
      const currentRunId = speakRunIdRef.current;
      cancelSpeechSynthesis();

      const utterance = new window.SpeechSynthesisUtterance(trimmed);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.98;

      utterance.onstart = () => {
        if (currentRunId === speakRunIdRef.current) {
          setIsSpeaking(true);
        }
      };

      utterance.onend = () => {
        if (currentRunId === speakRunIdRef.current) {
          setIsSpeaking(false);
        }
      };

      utterance.onerror = () => {
        if (currentRunId === speakRunIdRef.current) {
          setIsSpeaking(false);
        }
      };

      setIsSpeaking(true);
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        if (currentRunId === speakRunIdRef.current) {
          setIsSpeaking(false);
        }
      }
    },
    [isSupported, selectedVoice],
  );

  useEffect(() => {
    return () => {
      speakRunIdRef.current += 1;
      cancelSpeechSynthesis();
    };
  }, []);

  return {
    isSupported,
    hasVoice: selectedVoice !== null,
    isSpeaking,
    speak,
    cancel,
  };
}
