import type {
  CreateInterviewPayload,
  InterviewAccepted,
  InterviewDetail,
  InterviewQuestion,
  InterviewStatus,
  InterviewSummary,
  SubmitAnswerPayload,
} from '../types/interview';
import { apiClient } from './client';

export async function listInterviews(): Promise<InterviewSummary[]> {
  const response = await apiClient.get<InterviewSummary[]>('/api/v1/interviews/');
  return response.data;
}

export async function getInterview(id: number): Promise<InterviewDetail> {
  const response = await apiClient.get<InterviewDetail>(`/api/v1/interviews/${id}/`);
  return response.data;
}

export async function createInterview(
  payload: CreateInterviewPayload,
): Promise<InterviewAccepted> {
  const response = await apiClient.post<InterviewAccepted>(
    '/api/v1/interviews/',
    payload,
  );
  return response.data;
}

export async function submitInterviewAnswer(
  id: number,
  payload: SubmitAnswerPayload,
): Promise<InterviewQuestion> {
  const response = await apiClient.post<InterviewQuestion>(
    `/api/v1/interviews/${id}/answer/`,
    payload,
  );
  return response.data;
}

export async function finishInterview(
  id: number,
): Promise<{ id: number; status: InterviewStatus }> {
  const response = await apiClient.post<{ id: number; status: InterviewStatus }>(
    `/api/v1/interviews/${id}/finish/`,
    {},
  );
  return response.data;
}

export async function deleteInterview(id: number): Promise<void> {
  await apiClient.delete(`/api/v1/interviews/${id}/`);
}
