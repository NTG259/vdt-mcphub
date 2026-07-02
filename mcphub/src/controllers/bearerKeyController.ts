import { randomBytes } from 'node:crypto';
import { Request, Response } from 'express';
import { ApiResponse, BearerKey, BearerKeyAccessType, BearerKeyKind } from '../types/index.js';
import { getBearerKeyDao, getGroupDao, getUserDao } from '../dao/index.js';

const VALID_ACCESS_TYPES: BearerKeyAccessType[] = ['all', 'groups'];

type AuthenticatedUser = {
  id?: string;
  username?: string;
  isAdmin?: boolean;
};

const getAuthenticatedUser = (req: Request): AuthenticatedUser | undefined =>
  (req as any).user as AuthenticatedUser | undefined;

const maskToken = (token: string): string =>
  token.length > 12 ? `${token.slice(0, 8)}...${token.slice(-4)}` : '********';

const sanitizeKey = (key: BearerKey): BearerKey => ({
  ...key,
  kind: key.kind ?? 'system',
  token: maskToken(key.token),
});

const canManageKey = (user: AuthenticatedUser | undefined, key: BearerKey): boolean =>
  Boolean(user?.isAdmin || (user?.id && key.kind === 'user' && key.owner === user.id));

const sameKeyScope = (
  key: BearerKey,
  kind: BearerKeyKind,
  owner: string | undefined,
): boolean => (key.kind ?? 'system') === kind && (key.owner ?? '') === (owner ?? '');

const hasDuplicateKeyName = async (
  name: string,
  kind: BearerKeyKind,
  owner: string | undefined,
  excludeId?: string,
): Promise<boolean> => {
  const keys = await getBearerKeyDao().findAll();
  return keys.some(
    (key) =>
      key.id !== excludeId &&
      sameKeyScope(key, kind, owner) &&
      key.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
};

const resolveAllowedGroupIds = async (
  allowedGroups: unknown,
  res: Response,
): Promise<string[] | null> => {
  if (!Array.isArray(allowedGroups)) {
    return [];
  }

  const groupRefs = Array.from(
    new Set(
      allowedGroups
        .filter((groupRef): groupRef is string => typeof groupRef === 'string')
        .map((groupRef) => groupRef.trim())
        .filter(Boolean),
    ),
  );
  const groupDao = getGroupDao();
  const resolvedIds: string[] = [];
  const seenIds = new Set<string>();

  for (const groupRef of groupRefs) {
    const group = (await groupDao.findById(groupRef)) ?? (await groupDao.findByName(groupRef));
    if (!group) {
      res.status(400).json({ success: false, message: `Group not found: ${groupRef}` });
      return null;
    }
    if (!seenIds.has(group.id)) {
      resolvedIds.push(group.id);
      seenIds.add(group.id);
    }
  }

  return resolvedIds;
};

const validateSystemScope = (
  accessType: BearerKeyAccessType | undefined,
  res: Response,
): accessType is BearerKeyAccessType => {
  if (!accessType || !VALID_ACCESS_TYPES.includes(accessType)) {
    res.status(400).json({ success: false, message: 'Invalid accessType' });
    return false;
  }
  return true;
};

export const getBearerKeys = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user?.username) {
      res.status(403).json({ success: false, message: 'Authentication required' });
      return;
    }

    const dao = getBearerKeyDao();
    const keys = user.isAdmin ? await dao.findAll() : await dao.findByOwner(user.id!);
    const response: ApiResponse = {
      success: true,
      data: keys.map(sanitizeKey),
    };
    res.json(response);
  } catch (error) {
    console.error('Failed to get bearer keys:', error);
    res.status(500).json({ success: false, message: 'Failed to get bearer keys' });
  }
};

export const createBearerKey = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user?.username) {
      res.status(403).json({ success: false, message: 'Authentication required' });
      return;
    }

    const { name, enabled, kind: requestedKind, owner, accessType, allowedGroups } =
      req.body as Partial<BearerKey>;

    if (!name || typeof name !== 'string') {
      res.status(400).json({ success: false, message: 'Key name is required' });
      return;
    }

    const kind: BearerKeyKind = user.isAdmin ? requestedKind ?? 'system' : 'user';
    if (!['system', 'user'].includes(kind)) {
      res.status(400).json({ success: false, message: 'Invalid key kind' });
      return;
    }

    // owner body param is a username; convert to UUID for storage
    const ownerUsername = kind === 'user' ? (user.isAdmin ? owner : user.username) : undefined;
    let resolvedOwner: string | undefined;
    if (kind === 'user') {
      if (!ownerUsername || typeof ownerUsername !== 'string') {
        res.status(400).json({ success: false, message: 'User-level keys require an owner' });
        return;
      }
      const ownerUser = user.isAdmin
        ? await getUserDao().findByUsername(ownerUsername)
        : await getUserDao().findByUsername(user.username!);
      if (!ownerUser?.id) {
        res.status(400).json({ success: false, message: 'Bearer key owner not found' });
        return;
      }
      resolvedOwner = ownerUser.id;
    }

    const resolvedAccessType = kind === 'user' ? 'all' : accessType;
    if (kind === 'system' && !validateSystemScope(resolvedAccessType, res)) {
      return;
    }

    const trimmedName = name.trim();
    if (await hasDuplicateKeyName(trimmedName, kind, resolvedOwner)) {
      res.status(409).json({ success: false, message: 'Bearer key name already exists' });
      return;
    }

    const resolvedAllowedGroups =
      kind === 'system' && resolvedAccessType === 'groups'
        ? await resolveAllowedGroupIds(allowedGroups, res)
        : [];
    if (resolvedAllowedGroups === null) {
      return;
    }

    const key = await getBearerKeyDao().create({
      name: trimmedName,
      token: `mcphub_${randomBytes(32).toString('hex')}`,
      enabled: enabled ?? true,
      kind,
      owner: resolvedOwner,
      accessType: resolvedAccessType ?? 'all',
      allowedGroups: resolvedAllowedGroups,
    });

    res.status(201).json({
      success: true,
      data: key,
      message: 'Bearer key created. The token is only shown once.',
    } satisfies ApiResponse);
  } catch (error) {
    console.error('Failed to create bearer key:', error);
    res.status(500).json({ success: false, message: 'Failed to create bearer key' });
  }
};

export const updateBearerKey = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    if (!id) {
      res.status(400).json({ success: false, message: 'Key id is required' });
      return;
    }

    const dao = getBearerKeyDao();
    const existing = await dao.findById(id);
    if (!existing) {
      res.status(404).json({ success: false, message: 'Bearer key not found' });
      return;
    }

    const user = getAuthenticatedUser(req);
    if (!canManageKey(user, existing)) {
      res.status(403).json({ success: false, message: 'Forbidden' });
      return;
    }

    const { name, enabled, accessType, allowedGroups } =
      req.body as Partial<BearerKey>;
    const updates: Partial<BearerKey> = {};
    if (name !== undefined) {
      const trimmedName = name.trim();
      if (!trimmedName) {
        res.status(400).json({ success: false, message: 'Key name is required' });
        return;
      }
      if (await hasDuplicateKeyName(trimmedName, existing.kind ?? 'system', existing.owner, id)) {
        res.status(409).json({ success: false, message: 'Bearer key name already exists' });
        return;
      }
      updates.name = trimmedName;
    }
    if (enabled !== undefined) updates.enabled = enabled;

    if (existing.kind !== 'user' && user?.isAdmin) {
      if (accessType !== undefined) {
        if (!validateSystemScope(accessType, res)) return;
        updates.accessType = accessType;
        if (accessType === 'all') {
          updates.allowedGroups = [];
        }
      }
      if (allowedGroups !== undefined) {
        const resolvedAllowedGroups = await resolveAllowedGroupIds(allowedGroups, res);
        if (resolvedAllowedGroups === null) {
          return;
        }
        updates.allowedGroups = resolvedAllowedGroups;
      }
    }

    const updated = await dao.update(id, updates);
    res.json({ success: true, data: sanitizeKey(updated!) } satisfies ApiResponse);
  } catch (error) {
    console.error('Failed to update bearer key:', error);
    res.status(500).json({ success: false, message: 'Failed to update bearer key' });
  }
};

export const deleteBearerKey = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    if (!id) {
      res.status(400).json({ success: false, message: 'Key id is required' });
      return;
    }

    const dao = getBearerKeyDao();
    const existing = await dao.findById(id);
    if (!existing) {
      res.status(404).json({ success: false, message: 'Bearer key not found' });
      return;
    }

    if (!canManageKey(getAuthenticatedUser(req), existing)) {
      res.status(403).json({ success: false, message: 'Forbidden' });
      return;
    }

    await dao.delete(id);
    res.json({ success: true } satisfies ApiResponse);
  } catch (error) {
    console.error('Failed to delete bearer key:', error);
    res.status(500).json({ success: false, message: 'Failed to delete bearer key' });
  }
};
