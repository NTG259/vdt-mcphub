import { Request, Response } from 'express';

// ── Mock service layer ───────────────────────────────────────────
const mockGetAllUsers = jest.fn();
const mockGetUserByUsername = jest.fn();
const mockCreateNewUser = jest.fn();
const mockUpdateUser = jest.fn();
const mockDeleteUser = jest.fn();
const mockGetUserCount = jest.fn();
const mockGetAdminCount = jest.fn();

jest.mock('../../src/services/userService.js', () => ({
  getAllUsers: mockGetAllUsers,
  getUserByUsername: mockGetUserByUsername,
  createNewUser: mockCreateNewUser,
  updateUser: mockUpdateUser,
  deleteUser: mockDeleteUser,
  getUserCount: mockGetUserCount,
  getAdminCount: mockGetAdminCount,
}));

jest.mock('../../src/utils/passwordValidation.js', () => ({
  validatePasswordStrength: jest.fn(() => ({ isValid: true, errors: [] })),
}));

import {
  getUsers,
  getUser,
  createUser,
  updateExistingUser,
  deleteExistingUser,
  getUserStats,
} from '../../src/controllers/userController.js';

const makeRes = () => {
  const res = {
    json: jest.fn().mockReturnThis(),
    status: jest.fn().mockReturnThis(),
  };
  return res as unknown as Response;
};

const makeReq = (overrides: Record<string, any> = {}) =>
  ({
    body: {},
    params: {},
    user: { username: 'admin', isAdmin: true },
    ...overrides,
  }) as unknown as Request;

describe('userController', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ── getUsers ─────────────────────────────────────────────────

  describe('getUsers', () => {
    it('returns all users without passwords', async () => {
      mockGetAllUsers.mockResolvedValue([
        { username: 'alice', password: 'hashed', isAdmin: true, email: 'alice@x.com' },
        { username: 'bob', password: 'hashed2', isAdmin: false },
      ]);

      const res = makeRes();
      await getUsers(makeReq(), res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.arrayContaining([
            expect.not.objectContaining({ password: expect.anything() }),
          ]),
        }),
      );
      const call = (res.json as jest.Mock).mock.calls[0][0];
      expect(call.data).toHaveLength(2);
      expect(call.data[0]).not.toHaveProperty('password');
    });

    it('blocks non-admin with 403', async () => {
      const res = makeRes();
      await getUsers(makeReq({ user: { username: 'bob', isAdmin: false } }), res);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockGetAllUsers).not.toHaveBeenCalled();
    });
  });

  // ── getUser ──────────────────────────────────────────────────

  describe('getUser', () => {
    it('returns user data without password', async () => {
      mockGetUserByUsername.mockResolvedValue({
        username: 'alice',
        password: 'hashed',
        isAdmin: false,
        email: 'alice@x.com',
      });

      const res = makeRes();
      await getUser(makeReq({ params: { username: 'alice' } }), res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({ username: 'alice', email: 'alice@x.com' }),
        }),
      );
      const call = (res.json as jest.Mock).mock.calls[0][0];
      expect(call.data).not.toHaveProperty('password');
    });

    it('returns 404 when user not found', async () => {
      mockGetUserByUsername.mockResolvedValue(null);

      const res = makeRes();
      await getUser(makeReq({ params: { username: 'ghost' } }), res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns 400 when username param is missing', async () => {
      const res = makeRes();
      await getUser(makeReq({ params: {} }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockGetUserByUsername).not.toHaveBeenCalled();
    });

    it('blocks non-admin with 403', async () => {
      const res = makeRes();
      await getUser(
        makeReq({ user: { username: 'bob', isAdmin: false }, params: { username: 'alice' } }),
        res,
      );
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });

  // ── createUser ───────────────────────────────────────────────

  describe('createUser', () => {
    it('passes email to createNewUser service', async () => {
      mockCreateNewUser.mockResolvedValue({
        username: 'newuser',
        email: 'new@example.com',
        isAdmin: false,
      });

      const req = makeReq({
        body: { username: 'newuser', password: 'pass1234', isAdmin: false, email: 'new@example.com' },
      });
      const res = makeRes();

      await createUser(req, res);

      expect(mockCreateNewUser).toHaveBeenCalledWith('newuser', 'pass1234', false, 'new@example.com');
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({ email: 'new@example.com' }),
        }),
      );
    });

    it('works without email (backward compatible)', async () => {
      mockCreateNewUser.mockResolvedValue({
        username: 'newuser',
        isAdmin: false,
      });

      const req = makeReq({ body: { username: 'newuser', password: 'pass1234' } });
      const res = makeRes();

      await createUser(req, res);

      expect(mockCreateNewUser).toHaveBeenCalledWith('newuser', 'pass1234', false, undefined);
    });

    it('returns 400 when username or password missing', async () => {
      const req = makeReq({ body: { email: 'x@x.com' } });
      const res = makeRes();

      await createUser(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockCreateNewUser).not.toHaveBeenCalled();
    });

    it('does not expose password in response', async () => {
      mockCreateNewUser.mockResolvedValue({
        username: 'newuser',
        password: 'hashed',
        isAdmin: false,
      });

      const res = makeRes();
      await createUser(makeReq({ body: { username: 'newuser', password: 'pass1234' } }), res);

      const call = (res.json as jest.Mock).mock.calls[0][0];
      expect(call.data).not.toHaveProperty('password');
    });

    it('blocks non-admin with 403', async () => {
      const res = makeRes();
      await createUser(
        makeReq({ user: { username: 'bob', isAdmin: false }, body: { username: 'x', password: 'y' } }),
        res,
      );
      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockCreateNewUser).not.toHaveBeenCalled();
    });
  });

  // ── updateExistingUser ───────────────────────────────────────

  describe('updateExistingUser', () => {
    it('passes email to updateUser service', async () => {
      mockGetUserByUsername.mockResolvedValue({ username: 'testuser', isAdmin: false });
      mockUpdateUser.mockResolvedValue({
        username: 'testuser',
        email: 'updated@example.com',
        isAdmin: false,
      });

      const req = makeReq({
        params: { username: 'testuser' },
        body: { email: 'updated@example.com' },
      });
      const res = makeRes();

      await updateExistingUser(req, res);

      expect(mockUpdateUser).toHaveBeenCalledWith('testuser', {
        email: 'updated@example.com',
      });
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({ email: 'updated@example.com' }),
        }),
      );
    });

    it('updates isAdmin and email together', async () => {
      mockGetUserByUsername.mockResolvedValue({ username: 'testuser', isAdmin: false });
      mockUpdateUser.mockResolvedValue({
        username: 'testuser',
        email: 'admin@example.com',
        isAdmin: true,
      });

      const req = makeReq({
        params: { username: 'testuser' },
        body: { isAdmin: true, email: 'admin@example.com' },
      });
      const res = makeRes();

      await updateExistingUser(req, res);

      expect(mockUpdateUser).toHaveBeenCalledWith('testuser', {
        isAdmin: true,
        email: 'admin@example.com',
      });
    });

    it('prevents removing admin from last admin', async () => {
      mockGetUserByUsername.mockResolvedValue({ username: 'admin', isAdmin: true });
      mockGetAdminCount.mockResolvedValue(1);

      const req = makeReq({
        params: { username: 'admin' },
        body: { isAdmin: false },
      });
      const res = makeRes();

      await updateExistingUser(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it('returns 400 when no field provided to update', async () => {
      const req = makeReq({
        params: { username: 'testuser' },
        body: {},
      });
      const res = makeRes();

      await updateExistingUser(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it('returns 403 when caller is not admin', async () => {
      const req = makeReq({
        user: { username: 'regular', isAdmin: false },
        params: { username: 'testuser' },
        body: { email: 'x@x.com' },
      });
      const res = makeRes();

      await updateExistingUser(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
    });

    it('returns 404 when updated user not found', async () => {
      mockGetUserByUsername.mockResolvedValue({ username: 'testuser', isAdmin: false });
      mockUpdateUser.mockResolvedValue(null);

      const req = makeReq({
        params: { username: 'testuser' },
        body: { email: 'x@x.com' },
      });
      const res = makeRes();

      await updateExistingUser(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  // ── deleteExistingUser ───────────────────────────────────────

  describe('deleteExistingUser', () => {
    it('deletes another user and returns success', async () => {
      mockDeleteUser.mockResolvedValue(true);

      const req = makeReq({
        params: { username: 'target' },
        user: { username: 'admin', isAdmin: true },
      });
      const res = makeRes();

      await deleteExistingUser(req, res);

      expect(mockDeleteUser).toHaveBeenCalledWith('target');
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true }),
      );
    });

    it('prevents admin from deleting own account', async () => {
      const req = makeReq({
        params: { username: 'admin' },
        user: { username: 'admin', isAdmin: true },
      });
      const res = makeRes();

      await deleteExistingUser(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockDeleteUser).not.toHaveBeenCalled();
    });

    it('returns 400 when user not found or delete fails', async () => {
      mockDeleteUser.mockResolvedValue(false);

      const req = makeReq({
        params: { username: 'ghost' },
        user: { username: 'admin', isAdmin: true },
      });
      const res = makeRes();

      await deleteExistingUser(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('blocks non-admin with 403', async () => {
      const req = makeReq({
        user: { username: 'bob', isAdmin: false },
        params: { username: 'alice' },
      });
      const res = makeRes();

      await deleteExistingUser(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockDeleteUser).not.toHaveBeenCalled();
    });
  });

  // ── getUserStats ─────────────────────────────────────────────

  describe('getUserStats', () => {
    it('returns total, admin, and regular user counts', async () => {
      mockGetUserCount.mockResolvedValue(10);
      mockGetAdminCount.mockResolvedValue(2);

      const res = makeRes();
      await getUserStats(makeReq(), res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: { totalUsers: 10, adminUsers: 2, regularUsers: 8 },
        }),
      );
    });

    it('blocks non-admin with 403', async () => {
      const res = makeRes();
      await getUserStats(makeReq({ user: { username: 'bob', isAdmin: false } }), res);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockGetUserCount).not.toHaveBeenCalled();
    });
  });
});
