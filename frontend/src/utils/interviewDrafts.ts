export const INTERVIEW_DRAFT_PREFIX = 'careerforge_interview_draft_';
const MAX_DRAFT_CHARS = 3000;

export function buildInterviewDraftKey(
  userId: number,
  sessionId: number,
  questionOrder: number,
): string {
  return `${INTERVIEW_DRAFT_PREFIX}${userId}_${sessionId}_${questionOrder}`;
}

export function readInterviewDraft(key: string): string {
  try {
    return window.sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export function writeInterviewDraft(key: string, value: string): void {
  try {
    if (!value) {
      window.sessionStorage.removeItem(key);
      return;
    }
    window.sessionStorage.setItem(key, value.slice(0, MAX_DRAFT_CHARS));
  } catch {
    // Ignore storage quota or blocked-storage errors so UI keeps working.
  }
}

export function removeInterviewDraft(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors safely.
  }
}

export function clearAllInterviewDrafts(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(INTERVIEW_DRAFT_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors safely.
  }
}
