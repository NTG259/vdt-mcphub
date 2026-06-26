import { ApiResponse, TestModelOption } from '@/types';
import { apiGet } from '../utils/fetchInterceptor';

export async function fetchTestModels(): Promise<TestModelOption[]> {
  const response: ApiResponse<TestModelOption[]> = await apiGet('/testing/models');
  if (!response.success || !response.data) {
    throw new Error('Failed to fetch test models');
  }
  return response.data;
}
