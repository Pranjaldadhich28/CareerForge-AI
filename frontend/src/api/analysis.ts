import type {
  AnalysisAccepted,
  AnalysisDetail,
  AnalysisSummary,
  CreateAnalysisPayload,
} from '../types/analysis';
import { apiClient } from './client';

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
): Promise<AnalysisAccepted> {
  const response = await apiClient.post<AnalysisAccepted>('/api/v1/analysis/', payload);
  return response.data;
}

export async function deleteAnalysis(id: number): Promise<void> {
  await apiClient.delete(`/api/v1/analysis/${id}/`);
}
