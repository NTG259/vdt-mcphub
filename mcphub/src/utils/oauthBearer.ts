import { IUser, SystemConfig } from '../types/index.js';

export const resolveOAuthUserFromToken = async (_token?: string): Promise<IUser | null> => {
  return null;
};

export const resolveOAuthUserFromAuthHeader = async (
  _authHeader?: string,
): Promise<IUser | null> => {
  return null;
};

export const resolveOAuthUserFromHeaders = async (
  _headers: Record<string, string | string[] | undefined>,
  _systemConfig?: SystemConfig | null,
): Promise<IUser | null> => {
  return null;
};
