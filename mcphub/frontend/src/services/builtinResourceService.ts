import { BuiltinResource, ApiResponse } from '@/types';
import { apiGet, apiPost, apiPut, apiDelete } from '../utils/fetchInterceptor';

type DeleteResponse = ApiResponse & { code?: string; details?: { skills?: string[] } };

export const getBuiltinResources = async (): Promise<BuiltinResource[]> => {
  const response: ApiResponse<BuiltinResource[]> = await apiGet('/resources');
  if (!response.success) {
    throw new Error(response.message || 'Failed to fetch built-in resources');
  }
  return response.data || [];
};

export const getBuiltinResourceById = async (id: string): Promise<BuiltinResource> => {
  const response: ApiResponse<BuiltinResource> = await apiGet(`/resources/${id}`);
  if (!response.success) {
    throw new Error(response.message || 'Failed to fetch built-in resource');
  }
  return response.data!;
};

export const createBuiltinResource = async (
  resource: Omit<BuiltinResource, 'id'>,
): Promise<BuiltinResource> => {
  const response: ApiResponse<BuiltinResource> = await apiPost('/resources', resource);
  if (!response.success) {
    throw new Error(response.message || 'Failed to create built-in resource');
  }
  return response.data!;
};

export const updateBuiltinResource = async (
  id: string,
  resource: Partial<BuiltinResource>,
): Promise<BuiltinResource> => {
  const response: ApiResponse<BuiltinResource> = await apiPut(`/resources/${id}`, resource);
  if (!response.success) {
    throw new Error(response.message || 'Failed to update built-in resource');
  }
  return response.data!;
};

export const deleteBuiltinResource = async (id: string, force = false): Promise<DeleteResponse> => {
  const url = force ? `/resources/${id}?force=true` : `/resources/${id}`;
  return await apiDelete(url);
};
