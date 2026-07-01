// ── Mock UserRepository ───────────────────────────────────────────
const mockRepo = {
  findAll: jest.fn(),
  findByUsername: jest.fn(),
  findById: jest.fn(),
  findByEmail: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  exists: jest.fn(),
  count: jest.fn(),
  findAdmins: jest.fn(),
};

jest.mock('../../src/db/repositories/UserRepository.js', () => ({
  UserRepository: jest.fn().mockImplementation(() => mockRepo),
}));

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed-pw'),
  compare: jest.fn(),
}));

import { UserDaoDbImpl } from '../../src/dao/UserDaoDbImpl.js';
import bcrypt from 'bcrypt';

const dbUser = (overrides: Record<string, any> = {}) => ({
  id: 'uuid-1',
  username: 'testuser',
  password: 'hashed',
  isAdmin: false,
  email: null as string | null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('UserDaoDbImpl', () => {
  let dao: UserDaoDbImpl;

  beforeEach(() => {
    jest.clearAllMocks();
    dao = new UserDaoDbImpl();
  });

  // ── toIUser mapping ─────────────────────────────────────────

  describe('toIUser mapping', () => {
    it('maps null email to undefined', async () => {
      mockRepo.findByUsername.mockResolvedValue(dbUser({ email: null }));
      const result = await dao.findByUsername('testuser');
      expect(result!.email).toBeUndefined();
    });

    it('preserves email when present', async () => {
      mockRepo.findByUsername.mockResolvedValue(dbUser({ email: 'a@b.com' }));
      const result = await dao.findByUsername('testuser');
      expect(result!.email).toBe('a@b.com');
    });

    it('does not expose extra db fields', async () => {
      mockRepo.findByUsername.mockResolvedValue(dbUser());
      const result = await dao.findByUsername('testuser');
      expect(result).not.toHaveProperty('createdAt');
      expect(result).not.toHaveProperty('updatedAt');
    });
  });

  // ── findAll ─────────────────────────────────────────────────

  describe('findAll', () => {
    it('returns all users mapped', async () => {
      mockRepo.findAll.mockResolvedValue([
        dbUser({ username: 'alice', email: 'alice@x.com' }),
        dbUser({ username: 'bob', email: null }),
      ]);
      const result = await dao.findAll();
      expect(result).toHaveLength(2);
      expect(result[0].username).toBe('alice');
      expect(result[0].email).toBe('alice@x.com');
      expect(result[1].email).toBeUndefined();
    });

    it('returns empty array when no users', async () => {
      mockRepo.findAll.mockResolvedValue([]);
      const result = await dao.findAll();
      expect(result).toEqual([]);
    });
  });

  // ── findByUsername / findById ────────────────────────────────

  describe('findByUsername', () => {
    it('returns mapped user when found', async () => {
      mockRepo.findByUsername.mockResolvedValue(dbUser());
      const result = await dao.findByUsername('testuser');
      expect(result).not.toBeNull();
      expect(result!.username).toBe('testuser');
      expect(result!.password).toBe('hashed');
      expect(result!.isAdmin).toBe(false);
    });

    it('returns null when user not found', async () => {
      mockRepo.findByUsername.mockResolvedValue(null);
      const result = await dao.findByUsername('nonexistent');
      expect(result).toBeNull();
    });
  });

  describe('findById', () => {
    it('delegates to repository.findByUsername', async () => {
      mockRepo.findByUsername.mockResolvedValue(dbUser());
      const result = await dao.findById('testuser');
      expect(mockRepo.findByUsername).toHaveBeenCalledWith('testuser');
      expect(result).not.toBeNull();
    });
  });

  describe('findByUuid', () => {
    it('delegates to repository.findById and maps the result', async () => {
      mockRepo.findById.mockResolvedValue(dbUser({ id: 'uuid-1' }));
      const result = await dao.findByUuid('uuid-1');
      expect(mockRepo.findById).toHaveBeenCalledWith('uuid-1');
      expect(result!.id).toBe('uuid-1');
    });

    it('returns null when no user matches the uuid', async () => {
      mockRepo.findById.mockResolvedValue(null);
      const result = await dao.findByUuid('missing-uuid');
      expect(result).toBeNull();
    });
  });

  // ── findByEmail ──────────────────────────────────────────────

  describe('findByEmail', () => {
    it('returns mapped user when email found', async () => {
      mockRepo.findByEmail.mockResolvedValue(dbUser({ email: 'test@example.com' }));
      const result = await dao.findByEmail('test@example.com');
      expect(result).not.toBeNull();
      expect(result!.email).toBe('test@example.com');
      expect(mockRepo.findByEmail).toHaveBeenCalledWith('test@example.com');
    });

    it('returns null when email not found', async () => {
      mockRepo.findByEmail.mockResolvedValue(null);
      const result = await dao.findByEmail('unknown@x.com');
      expect(result).toBeNull();
    });
  });

  // ── create ───────────────────────────────────────────────────

  describe('create', () => {
    it('passes all fields to repository', async () => {
      mockRepo.create.mockImplementation(async (u: any) => dbUser(u));

      await dao.create({
        username: 'newuser',
        password: 'hashed',
        isAdmin: true,
        email: 'new@example.com',
      });

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          username: 'newuser',
          password: 'hashed',
          isAdmin: true,
          email: 'new@example.com',
        }),
      );
    });

    it('defaults isAdmin to false when not provided', async () => {
      mockRepo.create.mockImplementation(async (u: any) => dbUser(u));

      await dao.create({ username: 'newuser', password: 'hashed' } as any);

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ isAdmin: false }),
      );
    });

    it('converts undefined email to null', async () => {
      mockRepo.create.mockImplementation(async (u: any) => dbUser(u));

      await dao.create({ username: 'newuser', password: 'hashed', isAdmin: false });

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ email: null }),
      );
    });
  });

  // ── createWithHashedPassword ─────────────────────────────────

  describe('createWithHashedPassword', () => {
    it('hashes the plain password before storing', async () => {
      mockRepo.create.mockImplementation(async (u: any) => dbUser(u));

      await dao.createWithHashedPassword('newuser', 'plaintext', false, 'e@x.com');

      expect(bcrypt.hash).toHaveBeenCalledWith('plaintext', 10);
      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ password: 'hashed-pw', email: 'e@x.com' }),
      );
    });

    it('stores user as non-admin by default', async () => {
      mockRepo.create.mockImplementation(async (u: any) => dbUser(u));

      await dao.createWithHashedPassword('newuser', 'plaintext');

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ isAdmin: false }),
      );
    });
  });

  // ── update ───────────────────────────────────────────────────

  describe('update', () => {
    it('updates password, isAdmin, and email together', async () => {
      mockRepo.update.mockResolvedValue(
        dbUser({ password: 'new-hash', isAdmin: true, email: 'updated@x.com' }),
      );

      const result = await dao.update('testuser', {
        password: 'new-hash',
        isAdmin: true,
        email: 'updated@x.com',
      });

      expect(mockRepo.update).toHaveBeenCalledWith(
        'testuser',
        expect.objectContaining({ password: 'new-hash', isAdmin: true, email: 'updated@x.com' }),
      );
      expect(result!.isAdmin).toBe(true);
    });

    it('does not include password in update when undefined', async () => {
      mockRepo.update.mockResolvedValue(dbUser());

      await dao.update('testuser', { isAdmin: true });

      const updateArg = mockRepo.update.mock.calls[0][1];
      expect(updateArg).not.toHaveProperty('password');
    });

    it('does not include email in update when undefined', async () => {
      mockRepo.update.mockResolvedValue(dbUser());

      await dao.update('testuser', { isAdmin: true });

      const updateArg = mockRepo.update.mock.calls[0][1];
      expect(updateArg).not.toHaveProperty('email');
    });

    it('sets email to null when email is explicitly null', async () => {
      mockRepo.update.mockResolvedValue(dbUser({ email: null }));

      await dao.update('testuser', { email: null as any });

      const updateArg = mockRepo.update.mock.calls[0][1];
      expect(updateArg).toHaveProperty('email', null);
    });

    it('returns null when user not found', async () => {
      mockRepo.update.mockResolvedValue(null);

      const result = await dao.update('ghost', { isAdmin: true });

      expect(result).toBeNull();
    });
  });

  // ── delete ───────────────────────────────────────────────────

  describe('delete', () => {
    it('delegates to repository and returns true on success', async () => {
      mockRepo.delete.mockResolvedValue(true);

      const result = await dao.delete('testuser');

      expect(result).toBe(true);
      expect(mockRepo.delete).toHaveBeenCalledWith('testuser');
    });

    it('returns false when user not found', async () => {
      mockRepo.delete.mockResolvedValue(false);

      const result = await dao.delete('ghost');

      expect(result).toBe(false);
    });
  });

  // ── exists ───────────────────────────────────────────────────

  describe('exists', () => {
    it('returns true when user exists', async () => {
      mockRepo.exists.mockResolvedValue(true);
      expect(await dao.exists('testuser')).toBe(true);
      expect(mockRepo.exists).toHaveBeenCalledWith('testuser');
    });

    it('returns false when user does not exist', async () => {
      mockRepo.exists.mockResolvedValue(false);
      expect(await dao.exists('ghost')).toBe(false);
    });
  });

  // ── count ────────────────────────────────────────────────────

  describe('count', () => {
    it('delegates to repository', async () => {
      mockRepo.count.mockResolvedValue(5);
      expect(await dao.count()).toBe(5);
      expect(mockRepo.count).toHaveBeenCalled();
    });
  });

  // ── validateCredentials ──────────────────────────────────────

  describe('validateCredentials', () => {
    it('returns false immediately when user not found', async () => {
      mockRepo.findByUsername.mockResolvedValue(null);

      const result = await dao.validateCredentials('ghost', 'pass');

      expect(result).toBe(false);
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('returns true when password matches', async () => {
      mockRepo.findByUsername.mockResolvedValue(dbUser({ password: 'hashed' }));
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await dao.validateCredentials('testuser', 'plaintext');

      expect(bcrypt.compare).toHaveBeenCalledWith('plaintext', 'hashed');
      expect(result).toBe(true);
    });

    it('returns false when password does not match', async () => {
      mockRepo.findByUsername.mockResolvedValue(dbUser({ password: 'hashed' }));
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await dao.validateCredentials('testuser', 'wrong');

      expect(result).toBe(false);
    });
  });

  // ── updatePassword ───────────────────────────────────────────

  describe('updatePassword', () => {
    it('hashes the new password and updates via repository', async () => {
      mockRepo.update.mockResolvedValue(dbUser({ password: 'hashed-pw' }));

      const result = await dao.updatePassword('testuser', 'newpass');

      expect(bcrypt.hash).toHaveBeenCalledWith('newpass', 10);
      expect(mockRepo.update).toHaveBeenCalledWith(
        'testuser',
        expect.objectContaining({ password: 'hashed-pw' }),
      );
      expect(result).toBe(true);
    });

    it('returns false when user not found', async () => {
      mockRepo.update.mockResolvedValue(null);

      const result = await dao.updatePassword('ghost', 'newpass');

      expect(result).toBe(false);
    });
  });

  // ── findAdmins ───────────────────────────────────────────────

  describe('findAdmins', () => {
    it('returns admin users mapped', async () => {
      mockRepo.findAdmins.mockResolvedValue([
        dbUser({ username: 'admin1', isAdmin: true }),
        dbUser({ username: 'admin2', isAdmin: true }),
      ]);

      const result = await dao.findAdmins();

      expect(result).toHaveLength(2);
      expect(result.every((u) => u.isAdmin)).toBe(true);
      expect(mockRepo.findAdmins).toHaveBeenCalled();
    });

    it('returns empty array when no admins exist', async () => {
      mockRepo.findAdmins.mockResolvedValue([]);
      const result = await dao.findAdmins();
      expect(result).toEqual([]);
    });
  });
});
