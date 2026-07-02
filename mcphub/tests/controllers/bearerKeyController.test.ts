import { Request, Response } from 'express';

const mockFindAll = jest.fn();
const mockFindByOwner = jest.fn();
const mockFindById = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockFindUserByUsername = jest.fn();
const mockGroupFindById = jest.fn();
const mockGroupFindByName = jest.fn();

jest.mock('../../src/dao/index.js', () => ({
  getBearerKeyDao: jest.fn(() => ({
    findAll: mockFindAll,
    findByOwner: mockFindByOwner,
    findById: mockFindById,
    create: mockCreate,
    update: mockUpdate,
    delete: mockDelete,
  })),
  getUserDao: jest.fn(() => ({
    findByUsername: mockFindUserByUsername,
  })),
  getGroupDao: jest.fn(() => ({
    findById: mockGroupFindById,
    findByName: mockGroupFindByName,
  })),
}));

import {
  createBearerKey,
  deleteBearerKey,
  getBearerKeys,
  updateBearerKey,
} from '../../src/controllers/bearerKeyController.js';

const makeReq = (overrides: Record<string, unknown> = {}) =>
  ({
    body: {},
    params: {},
    user: { id: 'alice', username: 'alice', isAdmin: false },
    ...overrides,
  }) as unknown as Request;

const makeRes = () => {
  const res = {
    json: jest.fn().mockReturnThis(),
    status: jest.fn().mockReturnThis(),
  };
  return res as unknown as Response;
};

const systemKey = (overrides: Record<string, any> = {}) => ({
  id: 'sys-1',
  name: 'system-key',
  token: 'mcphub_abcdefghijklmnopqrstuvwxyz123456',
  enabled: true,
  kind: 'system',
  accessType: 'all',
  allowedGroups: [],
  ...overrides,
});

const userKey = (overrides: Record<string, any> = {}) => ({
  id: 'key-1',
  name: 'cursor',
  token: 'mcphub_abcdefghijklmnopqrstuvwxyz',
  enabled: true,
  kind: 'user',
  owner: 'alice',
  accessType: 'all',
  allowedGroups: [],
  ...overrides,
});

describe('bearerKeyController', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Resolve any group ref (id or name) to a group whose id equals the ref,
    // so tests can assert on the same string they passed in as allowedGroups.
    mockGroupFindById.mockImplementation(async (ref: string) => ({ id: ref, name: ref }));
    // createBearerKey/updateBearerKey call hasDuplicateKeyName -> dao.findAll() unconditionally;
    // default to no existing keys unless a test overrides it.
    mockFindAll.mockResolvedValue([]);
  });

  // ── getBearerKeys ────────────────────────────────────────────

  describe('getBearerKeys', () => {
    it('non-admin lists own keys only and masks tokens', async () => {
      mockFindByOwner.mockResolvedValue([userKey()]);
      const res = makeRes();

      await getBearerKeys(makeReq(), res);

      expect(mockFindByOwner).toHaveBeenCalledWith('alice');
      expect(mockFindAll).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: [
          expect.objectContaining({
            token: expect.stringMatching(/\.\.\..*$/),
            kind: 'user',
            owner: 'alice',
          }),
        ],
      });
    });

    it('admin lists all keys via findAll', async () => {
      mockFindAll.mockResolvedValue([
        userKey({ owner: 'alice' }),
        systemKey(),
      ]);
      const res = makeRes();

      await getBearerKeys(makeReq({ user: { username: 'admin', isAdmin: true } }), res);

      expect(mockFindAll).toHaveBeenCalled();
      expect(mockFindByOwner).not.toHaveBeenCalled();

      const call = (res.json as jest.Mock).mock.calls[0][0];
      expect(call.success).toBe(true);
      expect(call.data).toHaveLength(2);
    });

    it('returns 403 when user not authenticated', async () => {
      const res = makeRes();

      await getBearerKeys(makeReq({ user: undefined }), res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockFindAll).not.toHaveBeenCalled();
      expect(mockFindByOwner).not.toHaveBeenCalled();
    });

    it('masks tokens so full value is never exposed', async () => {
      mockFindByOwner.mockResolvedValue([userKey({ token: 'mcphub_abcdefghijklmnopqrstuvwxyz' })]);
      const res = makeRes();

      await getBearerKeys(makeReq(), res);

      const call = (res.json as jest.Mock).mock.calls[0][0];
      expect(call.data[0].token).not.toBe('mcphub_abcdefghijklmnopqrstuvwxyz');
      expect(call.data[0].token).toContain('...');
    });
  });

  // ── createBearerKey ──────────────────────────────────────────

  describe('createBearerKey', () => {
    it('non-admin is forced to user kind owned by caller', async () => {
      mockFindUserByUsername.mockResolvedValue({ id: 'alice', username: 'alice', isAdmin: false });
      mockCreate.mockImplementation(async (data: any) => ({ id: 'key-1', ...data }));
      const res = makeRes();

      await createBearerKey(
        makeReq({
          body: {
            name: 'cursor',
            kind: 'system',
            owner: 'bob',
            accessType: 'groups',
            allowedGroups: ['admins'],
          },
        }),
        res,
      );

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'cursor',
          kind: 'user',
          owner: 'alice',
          accessType: 'all',
          allowedGroups: [],
          token: expect.stringMatching(/^mcphub_[0-9a-f]{64}$/),
        }),
      );
      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('admin can create a system key with accessType groups', async () => {
      mockCreate.mockImplementation(async (data: any) => ({ id: 'sys-1', ...data }));
      const res = makeRes();

      await createBearerKey(
        makeReq({
          user: { username: 'admin', isAdmin: true },
          body: {
            name: 'search-agent',
            kind: 'system',
            accessType: 'groups',
            allowedGroups: ['search-tools'],
          },
        }),
        res,
      );

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'system',
          accessType: 'groups',
          allowedGroups: ['search-tools'],
        }),
      );
      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('returns 400 when name is missing', async () => {
      const res = makeRes();

      await createBearerKey(makeReq({ body: { accessType: 'all' } }), res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns 400 when system key has invalid accessType', async () => {
      const res = makeRes();

      await createBearerKey(
        makeReq({
          user: { username: 'admin', isAdmin: true },
          body: { name: 'key', kind: 'system', accessType: 'invalid' },
        }),
        res,
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns 403 when user is not authenticated', async () => {
      const res = makeRes();

      await createBearerKey(makeReq({ user: undefined, body: { name: 'key' } }), res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns 400 when user key owner does not exist', async () => {
      mockFindUserByUsername.mockResolvedValue(null);
      const res = makeRes();

      await createBearerKey(
        makeReq({
          user: { username: 'admin', isAdmin: true },
          body: { name: 'key', kind: 'user', owner: 'ghost' },
        }),
        res,
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns full token (unmasked) in creation response', async () => {
      mockFindUserByUsername.mockResolvedValue({ id: 'alice', username: 'alice' });
      mockCreate.mockImplementation(async (data: any) => ({ id: 'k1', ...data }));
      const res = makeRes();

      await createBearerKey(makeReq({ body: { name: 'cursor' } }), res);

      const call = (res.json as jest.Mock).mock.calls[0][0];
      expect(call.data.token).toMatch(/^mcphub_[0-9a-f]{64}$/);
    });
  });

  // ── updateBearerKey ──────────────────────────────────────────

  describe('updateBearerKey', () => {
    it('returns 403 when non-admin tries to update another user key', async () => {
      mockFindById.mockResolvedValue(userKey({ owner: 'bob' }));
      const res = makeRes();

      await updateBearerKey(makeReq({ params: { id: 'key-1' }, body: { enabled: false } }), res);

      expect(mockUpdate).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it('user can update name and enabled on own key', async () => {
      mockFindById.mockResolvedValue(userKey());
      mockUpdate.mockResolvedValue(userKey({ name: 'updated', enabled: false }));
      const res = makeRes();

      await updateBearerKey(
        makeReq({ params: { id: 'key-1' }, body: { name: 'updated', enabled: false } }),
        res,
      );

      expect(mockUpdate).toHaveBeenCalledWith('key-1', { name: 'updated', enabled: false });
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it('admin can update accessType and allowedGroups on system key', async () => {
      mockFindById.mockResolvedValue(systemKey());
      mockUpdate.mockResolvedValue(
        systemKey({ accessType: 'groups', allowedGroups: ['search-tools'] }),
      );
      const res = makeRes();

      await updateBearerKey(
        makeReq({
          user: { username: 'admin', isAdmin: true },
          params: { id: 'sys-1' },
          body: { accessType: 'groups', allowedGroups: ['search-tools'] },
        }),
        res,
      );

      expect(mockUpdate).toHaveBeenCalledWith(
        'sys-1',
        expect.objectContaining({ accessType: 'groups', allowedGroups: ['search-tools'] }),
      );
    });

    it('returns 400 when admin updates system key with invalid accessType', async () => {
      mockFindById.mockResolvedValue(systemKey());
      const res = makeRes();

      await updateBearerKey(
        makeReq({
          user: { username: 'admin', isAdmin: true },
          params: { id: 'sys-1' },
          body: { accessType: 'invalid' },
        }),
        res,
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('returns 404 when key not found', async () => {
      mockFindById.mockResolvedValue(undefined);
      const res = makeRes();

      await updateBearerKey(makeReq({ params: { id: 'ghost' }, body: { enabled: false } }), res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  // ── deleteBearerKey ──────────────────────────────────────────

  describe('deleteBearerKey', () => {
    it('returns 403 when non-admin tries to delete another user key', async () => {
      mockFindById.mockResolvedValue(userKey({ owner: 'bob' }));
      const res = makeRes();

      await deleteBearerKey(makeReq({ params: { id: 'key-1' } }), res);

      expect(mockDelete).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it('user can delete own key', async () => {
      mockFindById.mockResolvedValue(userKey());
      mockDelete.mockResolvedValue(true);
      const res = makeRes();

      await deleteBearerKey(makeReq({ params: { id: 'key-1' } }), res);

      expect(mockDelete).toHaveBeenCalledWith('key-1');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it('admin can delete any key', async () => {
      mockFindById.mockResolvedValue(systemKey());
      mockDelete.mockResolvedValue(true);
      const res = makeRes();

      await deleteBearerKey(
        makeReq({ user: { username: 'admin', isAdmin: true }, params: { id: 'sys-1' } }),
        res,
      );

      expect(mockDelete).toHaveBeenCalledWith('sys-1');
    });

    it('returns 404 when key not found', async () => {
      mockFindById.mockResolvedValue(undefined);
      const res = makeRes();

      await deleteBearerKey(makeReq({ params: { id: 'ghost' } }), res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockDelete).not.toHaveBeenCalled();
    });
  });
});
