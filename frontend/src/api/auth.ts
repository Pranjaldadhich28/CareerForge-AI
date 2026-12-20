import type { AuthTokens, LoginPayload, RegisterPayload, User } from '../types/auth';
import { apiClient } from './client';

export async function registerUser(payload: RegisterPayload): Promise<User> {
  const response = await apiClient.post<User>('/api/v1/auth/register/', payload);
  return response.data;
}

export async function loginUser(payload: LoginPayload): Promise<AuthTokens> {
  const response = await apiClient.post<AuthTokens>('/api/v1/auth/login/', payload);
  return response.data;
}

export async function fetchCurrentUser(): Promise<User> {
  const response = await apiClient.get<User>('/api/v1/auth/me/');
  return response.data;
}
