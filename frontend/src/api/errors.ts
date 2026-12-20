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
