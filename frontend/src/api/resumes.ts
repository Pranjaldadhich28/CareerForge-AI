import type { ResumeSummary } from '../types/analysis';
import { apiClient } from './client';

export async function listResumes(): Promise<ResumeSummary[]> {
  const response = await apiClient.get<ResumeSummary[]>('/api/v1/resumes/');
  return response.data;
}

export async function uploadResume(file: File): Promise<ResumeSummary> {
  const formData = new FormData();
  formData.append('file', file);

  // Unset the instance's default application/json header so the browser sets
  // multipart/form-data with the proper boundary automatically.
  const response = await apiClient.post<ResumeSummary>('/api/v1/resumes/', formData, {
    headers: { 'Content-Type': undefined },
  });
  return response.data;
}

export async function deleteResume(id: number): Promise<void> {
  await apiClient.delete(`/api/v1/resumes/${id}/`);
}
