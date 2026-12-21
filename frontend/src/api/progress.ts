import axios from 'axios';
import type { ProgressResponse } from '../types/progress';
import { apiClient } from './client';
import { parseApiError } from './errors';

export async function getProgress(): Promise<ProgressResponse> {
  const response = await apiClient.get<ProgressResponse>('/api/v1/progress/');
  return response.data;
}

export function parseProgressError(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return 'Unable to load progress right now. Please try again.';
  }

  const isTimeout =
    error.code === 'ECONNABORTED' ||
    (typeof error.message === 'string' &&
      error.message.toLowerCase().includes('timeout'));
  const isNetworkError = !error.response || error.message === 'Network Error';

  if (isTimeout || isNetworkError) {
    return 'Unable to reach the server. Please check your connection and try again.';
  }

  const parsed = parseApiError(
    error,
    'Unable to load progress right now. Please try again.',
  );
  return parsed.message;
}
