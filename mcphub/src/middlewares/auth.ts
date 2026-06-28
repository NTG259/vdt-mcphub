import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import defaultConfig from '../config/index.js';
import { JWT_SECRET } from '../config/jwt.js';
import { getBearerKeyDao, getSystemConfigDao } from '../dao/index.js';
import { BearerKey, SystemConfig } from '../types/index.js';
import { safeCompare } from '../utils/safeCompare.js';
import { getBearerTokenFromHeaders } from '../utils/bearerAuth.js';

const isTestEnv =
  process.env.NODE_ENV === 'test' ||
  process.env.JEST_WORKER_ID !== undefined ||
  process.env.VITEST_WORKER_ID !== undefined;

const validateBearerAuth = async (req: Request, systemConfig?: SystemConfig | null): Promise<BearerKey | null> => {
  const enableBearerAuth = systemConfig?.routing?.enableBearerAuth ?? true;
  if (!enableBearerAuth) {
    return null;
  }

  const bearerKeyDao = getBearerKeyDao();
  const enabledKeys = await bearerKeyDao.findEnabled();

  // If there are no enabled keys, bearer auth via static keys is disabled
  if (enabledKeys.length === 0) {
    return null;
  }

  const token = getBearerTokenFromHeaders(req.headers, systemConfig);
  if (!token) {
    return null;
  }

  const matchingKey: BearerKey | undefined = enabledKeys.find((key) => safeCompare(key.token, token));
  if (!matchingKey) {
    console.warn('Bearer auth failed: token did not match any configured bearer key');
    return null;
  }

  // Dashboard/API bearer authentication grants access to non-MCP management routes.
  // Scoped keys are enforced on MCP routes in sseService.ts and must not bypass
  // dashboard API authorization.
  if (matchingKey.kind === 'user' || matchingKey.accessType !== 'all') {
    console.warn(
      `Bearer auth denied for dashboard API: key id=${matchingKey.id}, name=${matchingKey.name} is not a system-level all-access key`,
    );
    return null;
  }

  console.log(
    `Bearer auth succeeded with key id=${matchingKey.id}, name=${matchingKey.name}, accessType=${matchingKey.accessType}`,
  );
  return matchingKey;
};

const readonlyAllowPaths = ['/tools/'];

const checkReadonly = (req: Request): boolean => {
  if (!defaultConfig.readonly) {
    return true;
  }

  for (const path of readonlyAllowPaths) {
    if (req.path.startsWith(defaultConfig.basePath + path)) {
      return true;
    }
  }

  return req.method === 'GET';
};

const createSkipAuthUser = () => ({
  username: 'guest',
  isAdmin: true,
});

const isDashboardApiRequest = (req: Request): boolean => {
  const basePath = defaultConfig.basePath || '';
  const apiPrefix = `${basePath}/api`;

  return (
    req.baseUrl === apiPrefix ||
    req.originalUrl === apiPrefix ||
    req.originalUrl.startsWith(`${apiPrefix}/`)
  );
};

// Middleware to authenticate JWT token
export const auth = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const t = (req as any).t;
  if (!checkReadonly(req)) {
    res.status(403).json({ success: false, message: t('api.errors.readonly') });
    return;
  }

  // Check if authentication is disabled globally
  const systemConfig = await getSystemConfigDao().get();
  const routingConfig = systemConfig?.routing || {
    enableGlobalRoute: true,
    enableGroupNameRoute: true,
    skipAuth: false,
  };

  // Check if bearer auth via configured keys can validate this request
  let matchingBearerKey: BearerKey | null = null;
  try {
    matchingBearerKey = await validateBearerAuth(req, systemConfig);
  } catch (error) {
    next(error as Error);
    return;
  }

  if (matchingBearerKey) {
    (req as any).user = {
      username: matchingBearerKey.owner || 'system',
      isAdmin: true,
    };
    (req as any).bearerKey = matchingBearerKey;
    next();
    return;
  }

  // Get token from header or query parameter
  const headerToken = req.header('x-auth-token');
  const queryToken = req.query.token as string;
  const token = headerToken || queryToken;

  if (!token && routingConfig.skipAuth && isDashboardApiRequest(req)) {
    (req as any).user = createSkipAuthUser();
    next();
    return;
  }

  // Check if no token
  if (!token) {
    res.status(401).json({ success: false, message: 'No token, authorization denied' });
    return;
  }

  // Verify JWT token
  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    // Add user from payload to request
    (req as any).user = (decoded as any).user;
    next();
  } catch (error) {
    res.status(401).json({ success: false, message: 'Token is not valid' });
  }
};

export const requireAdmin = (req: Request, res: Response, next: NextFunction): void => {
  const user = (req as any).user;
  if (!user?.isAdmin) {
    res.status(403).json({ success: false, message: 'Admin access required' });
    return;
  }
  next();
};
