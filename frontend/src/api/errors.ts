import axios from 'axios';

export interface ParsedApiError {
  message: string;
  fieldErrors: Record<string, string>;
}

/**
 * Extract readable field-level and general error messages from DRF responses.
 */
export function parseApiError(error: unknown, fallbackMessage: string): ParsedApiError {
  if (!axios.isAxiosError(error)) {
    return { message: fallbackMessage, fieldErrors: {} };
  }

  const data: unknown = error.response?.data;
  if (!data || typeof data !== 'object') {
    if (error.message === 'Network Error') {
      return {
        message:
          'Unable to reach the server. Please check that the backend is running.',
        fieldErrors: {},
      };
    }
    return { message: fallbackMessage, fieldErrors: {} };
  }

  const record = data as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};
  let generalMessage = '';

  if (typeof record.detail === 'string') {
    generalMessage = record.detail;
  }

  for (const [key, value] of Object.entries(record)) {
    if (key === 'detail') continue;
    if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'string') {
      if (key === 'non_field_errors') {
        generalMessage = value.join(' ');
      } else {
        fieldErrors[key] = value.join(' ');
      }
    } else if (typeof value === 'string') {
      fieldErrors[key] = value;
    }
  }

  if (!generalMessage) {
    const firstFieldError = Object.values(fieldErrors)[0];
    generalMessage = firstFieldError || fallbackMessage;
  }

  return { message: generalMessage, fieldErrors };
}

/**
 * Map backend safe analysis error codes to friendly English messages.
 */
export function getAnalysisErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case 'ai_busy':
      return 'The AI service was busy. Please try again in a few minutes.';
    case 'rate_limited':
      return 'The AI service rate limit was reached. Please try again later.';
    case 'invalid_response':
      return 'The AI returned an unusable response. Please try again.';
    case 'timeout':
      return 'The analysis took too long and was stopped. Please try again.';
    case 'queue_unavailable':
      return 'The analysis queue is unavailable right now. Please try again later.';
    case 'internal':
    default:
      return 'Something went wrong while analyzing. Please try again.';
  }
}

/**
 * Map resume/analysis API failures to safe, user-friendly English messages.
 */
export function parseAnalysisError(
  error: unknown,
  context: 'create' | 'resume' | 'analysis',
): ParsedApiError {
  if (!axios.isAxiosError(error)) {
    return {
      message: 'Something went wrong. Please try again.',
      fieldErrors: {},
    };
  }

  const isTimeout =
    error.code === 'ECONNABORTED' ||
    (typeof error.message === 'string' &&
      error.message.toLowerCase().includes('timeout'));
  const isNetworkError = !error.response || error.message === 'Network Error';

  if (isTimeout || isNetworkError) {
    return {
      message:
        'Unable to reach the server. Please check your connection and try again.',
      fieldErrors: {},
    };
  }

  const status = error.response?.status;

  if (status === 400) {
    return parseApiError(error, 'Please review the submitted details and try again.');
  }

  if (status === 404) {
    return {
      message: context === 'analysis' ? 'Analysis not found.' : 'Resume not found.',
      fieldErrors: {},
    };
  }

  if (status === 429) {
    return {
      message: 'Too many analyses requested. Please try again later.',
      fieldErrors: {},
    };
  }

  if (status === 503 && context === 'create') {
    return {
      message:
        'The analysis service is unavailable right now. Please try again in a few minutes.',
      fieldErrors: {},
    };
  }

  if (status === 502 || status === 503 || status === 504) {
    return {
      message: 'The AI service is busy right now. Please try again in a few minutes.',
      fieldErrors: {},
    };
  }

  return {
    message: 'Unable to complete the request right now. Please try again later.',
    fieldErrors: {},
  };
}

/**
 * Map backend safe interview error codes to friendly English messages.
 */
export function getInterviewErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case 'ai_busy':
      return 'The AI service was busy. Please try again in a few minutes.';
    case 'rate_limited':
      return 'The AI service rate limit was reached. Please try again later.';
    case 'invalid_response':
      return 'The AI returned an unusable response. Please try again.';
    case 'timeout':
      return 'The interview task took too long and was stopped. Please try again.';
    case 'queue_unavailable':
      return 'The interview queue is unavailable right now. Please try again later.';
    case 'internal':
    default:
      return 'Something went wrong while processing the interview. Please try again.';
  }
}

/**
 * Map interview API failures to safe, user-friendly English messages.
 */
export function parseInterviewError(
  error: unknown,
  context: 'create' | 'session' | 'answer' | 'finish',
): ParsedApiError {
  if (!axios.isAxiosError(error)) {
    return {
      message: 'Something went wrong. Please try again.',
      fieldErrors: {},
    };
  }

  const isTimeout =
    error.code === 'ECONNABORTED' ||
    (typeof error.message === 'string' &&
      error.message.toLowerCase().includes('timeout'));
  const isNetworkError = !error.response || error.message === 'Network Error';

  if (isTimeout || isNetworkError) {
    return {
      message:
        'Unable to reach the server. Please check your connection and try again.',
      fieldErrors: {},
    };
  }

  const status = error.response?.status;

  if (status === 400) {
    return parseApiError(error, 'Please review your input and try again.');
  }

  if (status === 404) {
    return {
      message: context === 'create' ? 'Resume not found.' : 'Interview not found.',
      fieldErrors: {},
    };
  }

  if (status === 409 && context === 'answer') {
    return {
      message: 'This question has already been answered or skipped.',
      fieldErrors: {},
    };
  }

  if (status === 429) {
    return {
      message:
        context === 'finish'
          ? 'Too many evaluation requests. Please try again later.'
          : "You've started too many interviews. Please try again later.",
      fieldErrors: {},
    };
  }

  if (status === 503 && (context === 'create' || context === 'finish')) {
    return {
      message:
        'The interview service is unavailable right now. Please try again in a few minutes.',
      fieldErrors: {},
    };
  }

  if (status === 502 || status === 503 || status === 504) {
    return {
      message: 'The AI service is busy right now. Please try again in a few minutes.',
      fieldErrors: {},
    };
  }

  return {
    message: 'Unable to complete the request right now. Please try again later.',
    fieldErrors: {},
  };
}
