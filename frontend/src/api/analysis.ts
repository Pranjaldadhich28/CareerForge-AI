import type {
  AnalysisDetail,
  AnalysisSummary,
  CreateAnalysisPayload,
} from '../types/analysis';
import { apiClient } from './client';

// Backend AI call has a 30s timeout with one possible retry.
const ANALYSIS_TIMEOUT_MS = 90_000;

export async function listAnalyses(): Promise<AnalysisSummary[]> {
  const response = await apiClient.get<AnalysisSummary[]>('/api/v1/analysis/');
  return response.data;
}

export async function getAnalysis(id: number): Promise<AnalysisDetail> {
  const response = await apiClient.get<AnalysisDetail>(`/api/v1/analysis/${id}/`);
  return response.data;
}

export async function createAnalysis(
  payload: CreateAnalysisPayload,
): Promise<AnalysisDetail> {
  const response = await apiClient.post<AnalysisDetail>('/api/v1/analysis/', payload, {
    timeout: ANALYSIS_TIMEOUT_MS,
  });
  return response.data;
}

export async function deleteAnalysis(id: number): Promise<void> {
  await apiClient.delete(`/api/v1/analysis/${id}/`);
}
