// ── Mock BearerKeyRepository ───────────────────────────────────────
const mockRepo = {
  findAll: jest.fn(),
  findById: jest.fn(),
  findByToken: jest.fn(),
  findByOwner: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  deleteByOwner: jest.fn(),
};

jest.mock('../../src/db/repositories/BearerKeyRepository.js', () => ({
  BearerKeyRepository: jest.fn().mockImplementation(() => mockRepo),
}));

import { BearerKeyDaoDbImpl } from '../../src/dao/BearerKeyDaoDbImpl.js';

const dbEntity = (overrides: Record<string, any> = {}) => ({
  id: 'uuid-1',
  name: 'test-key',
  token: 'mcphub_abc',
  enabled: true,
  kind: 'system' as const,
  owner: undefined as string | undefined,
  accessType: 'all' as const,
  allowedGroups: [] as string[],
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('BearerKeyDaoDbImpl', () => {
  let dao: BearerKeyDaoDbImpl;

  beforeEach(() => {
    jest.clearAllMocks();
    dao = new BearerKeyDaoDbImpl();
  });

  // ── toModel defaults ─────────────────────────────────────────

  describe('toModel defaults', () => {
    it('defaults kind to system when entity kind is null', async () => {
      mockRepo.findAll.mockResolvedValue([dbEntity({ kind: null })]);

      const result = await dao.findAll();

      expect(result[0].kind).toBe('system');
    });

    it('defaults allowedGroups to empty array when null', async () => {
      mockRepo.findAll.mockResolvedValue([dbEntity({ allowedGroups: null })]);

      const result = await dao.findAll();

      expect(result[0].allowedGroups).toEqual([]);
    });

    it('preserves kind user when set', async () => {
      mockRepo.findAll.mockResolvedValue([dbEntity({ kind: 'user', owner: 'alice' })]);

      const result = await dao.findAll();

      expect(result[0].kind).toBe('user');
      expect(result[0].owner).toBe('alice');
    });
  });

  // ── findAll ───────────────────────────────────────────────────

  describe('findAll', () => {
    it('returns all keys mapped from entities', async () => {
      mockRepo.findAll.mockResolvedValue([
        dbEntity({ id: 'k1', name: 'key1' }),
        dbEntity({ id: 'k2', name: 'key2', enabled: false }),
      ]);

      const result = await dao.findAll();

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('k1');
      expect(result[1].enabled).toBe(false);
    });

    it('returns empty array when no entities', async () => {
      mockRepo.findAll.mockResolvedValue([]);
      const result = await dao.findAll();
      expect(result).toEqual([]);
    });
  });

  // ── findEnabled ───────────────────────────────────────────────

  describe('findEnabled', () => {
    it('filters to only enabled keys', async () => {
      mockRepo.findAll.mockResolvedValue([
        dbEntity({ id: 'k1', enabled: true }),
        dbEntity({ id: 'k2', enabled: false }),
      ]);

      const result = await dao.findEnabled();

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('k1');
    });
  });

  // ── findById ─────────────────────────────────────────────────

  describe('findById', () => {
    it('returns mapped key when found', async () => {
      mockRepo.findById.mockResolvedValue(dbEntity({ id: 'k1' }));

      const result = await dao.findById('k1');

      expect(result).not.toBeUndefined();
      expect(result!.id).toBe('k1');
      expect(mockRepo.findById).toHaveBeenCalledWith('k1');
    });

    it('returns undefined when not found', async () => {
      mockRepo.findById.mockResolvedValue(null);

      const result = await dao.findById('nonexistent');

      expect(result).toBeUndefined();
    });
  });

  // ── findByToken ───────────────────────────────────────────────

  describe('findByToken', () => {
    it('returns mapped key when token matches', async () => {
      mockRepo.findByToken.mockResolvedValue(dbEntity({ token: 'mcphub_xyz' }));

      const result = await dao.findByToken('mcphub_xyz');

      expect(result).not.toBeUndefined();
      expect(result!.token).toBe('mcphub_xyz');
      expect(mockRepo.findByToken).toHaveBeenCalledWith('mcphub_xyz');
    });

    it('returns undefined when token not found', async () => {
      mockRepo.findByToken.mockResolvedValue(null);

      const result = await dao.findByToken('unknown');

      expect(result).toBeUndefined();
    });
  });

  // ── findByOwner ───────────────────────────────────────────────

  describe('findByOwner', () => {
    it('returns keys for given owner', async () => {
      mockRepo.findByOwner.mockResolvedValue([
        dbEntity({ id: 'k1', kind: 'user', owner: 'alice' }),
      ]);

      const result = await dao.findByOwner('alice');

      expect(result).toHaveLength(1);
      expect(result[0].owner).toBe('alice');
      expect(mockRepo.findByOwner).toHaveBeenCalledWith('alice');
    });

    it('returns empty array when owner has no keys', async () => {
      mockRepo.findByOwner.mockResolvedValue([]);
      const result = await dao.findByOwner('nobody');
      expect(result).toEqual([]);
    });
  });

  // ── create ───────────────────────────────────────────────────

  describe('create', () => {
    it('passes all fields to repository and returns mapped entity', async () => {
      const input = {
        name: 'new-key',
        token: 'mcphub_newtoken',
        enabled: true,
        kind: 'system' as const,
        owner: undefined,
        accessType: 'all' as const,
        allowedGroups: [],
      };
      mockRepo.create.mockResolvedValue(dbEntity({ ...input, id: 'k-new' }));

      const result = await dao.create(input);

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'new-key',
          token: 'mcphub_newtoken',
          kind: 'system',
          accessType: 'all',
          allowedGroups: [],
        }),
      );
      expect(result.id).toBe('k-new');
    });

    it('defaults kind to system and allowedGroups to [] when not provided', async () => {
      const input = {
        name: 'key',
        token: 'tok',
        enabled: true,
        accessType: 'all' as const,
        allowedGroups: undefined as any,
      };
      mockRepo.create.mockResolvedValue(dbEntity({ id: 'k1', kind: 'system', allowedGroups: [] }));

      await dao.create(input);

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'system', allowedGroups: [] }),
      );
    });
  });

  // ── update ───────────────────────────────────────────────────

  describe('update', () => {
    it('passes updates to repository and returns mapped entity', async () => {
      mockRepo.update.mockResolvedValue(
        dbEntity({ id: 'k1', name: 'updated', enabled: false }),
      );

      const result = await dao.update('k1', { name: 'updated', enabled: false });

      expect(mockRepo.update).toHaveBeenCalledWith(
        'k1',
        expect.objectContaining({ name: 'updated', enabled: false }),
      );
      expect(result!.name).toBe('updated');
    });

    it('returns null when entity not found', async () => {
      mockRepo.update.mockResolvedValue(null);

      const result = await dao.update('ghost', { name: 'x' });

      expect(result).toBeNull();
    });
  });

  // ── delete ───────────────────────────────────────────────────

  describe('delete', () => {
    it('delegates to repository and returns result', async () => {
      mockRepo.delete.mockResolvedValue(true);

      const result = await dao.delete('k1');

      expect(result).toBe(true);
      expect(mockRepo.delete).toHaveBeenCalledWith('k1');
    });

    it('returns false when key not found', async () => {
      mockRepo.delete.mockResolvedValue(false);
      const result = await dao.delete('ghost');
      expect(result).toBe(false);
    });
  });

  // ── deleteByOwner ─────────────────────────────────────────────

  describe('deleteByOwner', () => {
    it('delegates to repository and returns count', async () => {
      mockRepo.deleteByOwner.mockResolvedValue(3);

      const result = await dao.deleteByOwner('alice');

      expect(result).toBe(3);
      expect(mockRepo.deleteByOwner).toHaveBeenCalledWith('alice');
    });

    it('returns 0 when no keys deleted', async () => {
      mockRepo.deleteByOwner.mockResolvedValue(0);
      const result = await dao.deleteByOwner('nobody');
      expect(result).toBe(0);
    });
  });
});
