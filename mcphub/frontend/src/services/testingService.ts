import { ApiResponse, TestModelOption, TestSession, SandboxLease } from '@/types';
import { apiGet, apiPost } from '../utils/fetchInterceptor';

export async function fetchTestModels(): Promise<TestModelOption[]> {
  const response: ApiResponse<TestModelOption[]> = await apiGet('/testing/models');
  if (!response.success || !response.data) {
    throw new Error('Failed to fetch test models');
  }
  return response.data;
}

export async function createTestSession(input: {
  modelId: string;
  skillName: string;
  groupId: string;
  arguments?: Record<string, string>;
  notes?: string;
  sandboxEnabled?: boolean;
}): Promise<TestSession> {
  const response: ApiResponse<TestSession> = await apiPost('/testing/sessions', input);
  if (!response.success || !response.data) {
    throw new Error((response as any).error ?? 'Failed to create test session');
  }
  return response.data;
}

export async function getTestSession(id: string): Promise<TestSession> {
  const response: ApiResponse<TestSession> = await apiGet(`/testing/sessions/${id}`);
  if (!response.success || !response.data) {
    throw new Error('Failed to fetch test session');
  }
  return response.data;
}

export async function listTestSessions(): Promise<TestSession[]> {
  const response: ApiResponse<TestSession[]> = await apiGet('/testing/sessions');
  if (!response.success || !response.data) {
    throw new Error('Failed to fetch test sessions');
  }
  return response.data;
}

export async function cancelTestSession(id: string): Promise<TestSession> {
  const response: ApiResponse<TestSession> = await apiPost(`/testing/sessions/${id}/cancel`, {});
  if (!response.success || !response.data) {
    throw new Error('Failed to cancel test session');
  }
  return response.data;
}

export interface SandboxPoolStatus {
  total: number;
  available: number;
  leased: number;
  resetting: number;
  broken: number;
}

export async function getSandboxPoolStatus(): Promise<SandboxPoolStatus> {
  const response: ApiResponse<SandboxPoolStatus> = await apiGet('/testing/sandbox/pool');
  if (!response.success || !response.data) {
    throw new Error('Failed to fetch sandbox pool status');
  }
  return response.data;
}

export async function listSandboxLeases(): Promise<SandboxLease[]> {
  const response: ApiResponse<SandboxLease[]> = await apiGet('/testing/sandbox/leases');
  if (!response.success || !response.data) {
    throw new Error('Failed to fetch sandbox leases');
  }
  return response.data;
}

export async function repairSandboxLease(id: string): Promise<SandboxLease> {
  const response: ApiResponse<SandboxLease> = await apiPost(`/testing/sandbox/leases/${id}/repair`, {});
  if (!response.success || !response.data) {
    throw new Error((response as any).error ?? 'Failed to repair sandbox lease');
  }
  return response.data;
}

export async function markSandboxLeaseAvailable(id: string): Promise<SandboxLease> {
  const response: ApiResponse<SandboxLease> = await apiPost(`/testing/sandbox/leases/${id}/mark-available`, {});
  if (!response.success || !response.data) {
    throw new Error((response as any).error ?? 'Failed to mark sandbox lease as available');
  }
  return response.data;
}
