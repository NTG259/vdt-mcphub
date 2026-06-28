import fs from 'fs';
import os from 'os';
import path from 'path';

import { BearerKeyDaoImpl } from '../../src/dao/BearerKeyDao.js';

const writeSettings = (settingsPath: string, settings: unknown): void => {
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), 'utf8');
};

const readSettings = (settingsPath: string): any =>
  JSON.parse(fs.readFileSync(settingsPath, 'utf8'));

describe('BearerKeyDaoImpl', () => {
  let tmpDir: string;
  let settingsPath: string;
  let originalSettingsEnv: string | undefined;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcphub-bearer-keys-'));
    settingsPath = path.join(tmpDir, 'mcp_settings.json');

    originalSettingsEnv = process.env.MCPHUB_SETTING_PATH;
    process.env.MCPHUB_SETTING_PATH = settingsPath;
  });

  afterEach(() => {
    if (originalSettingsEnv === undefined) {
      delete process.env.MCPHUB_SETTING_PATH;
    } else {
      process.env.MCPHUB_SETTING_PATH = originalSettingsEnv;
    }

    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  // ── Migration ─────────────────────────────────────────────────

  describe('migration + settings caching', () => {
    it('does not rewrite settings when bearerKeys exists as an empty array', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        users: [],
        systemConfig: { routing: { enableBearerAuth: false, bearerAuthKey: '' } },
        bearerKeys: [],
      });

      const writeSpy = jest.spyOn(fs, 'writeFileSync');

      const dao = new BearerKeyDaoImpl();
      const enabled1 = await dao.findEnabled();
      const enabled2 = await dao.findEnabled();

      expect(enabled1).toEqual([]);
      expect(enabled2).toEqual([]);
      expect(writeSpy).not.toHaveBeenCalled();

      writeSpy.mockRestore();
    });

    it('migrates legacy bearerAuthKey only once', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        users: [],
        systemConfig: { routing: { enableBearerAuth: true, bearerAuthKey: 'legacy-token' } },
      });

      const writeSpy = jest.spyOn(fs, 'writeFileSync');

      const dao = new BearerKeyDaoImpl();

      const enabled1 = await dao.findEnabled();
      expect(enabled1).toHaveLength(1);
      expect(enabled1[0].token).toBe('legacy-token');
      expect(enabled1[0].enabled).toBe(true);

      const enabled2 = await dao.findEnabled();
      expect(enabled2).toHaveLength(1);

      expect(writeSpy).toHaveBeenCalledTimes(1);

      writeSpy.mockRestore();
    });
  });

  // ── findAll ───────────────────────────────────────────────────

  describe('findAll', () => {
    it('returns all keys regardless of enabled status', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'active', token: 'tok1', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
          { id: 'k2', name: 'inactive', token: 'tok2', enabled: false, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findAll();

      expect(result).toHaveLength(2);
    });

    it('normalizes missing kind to system', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'key', token: 'tok', enabled: true, accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findAll();

      expect(result[0].kind).toBe('system');
    });
  });

  // ── findEnabled ───────────────────────────────────────────────

  describe('findEnabled', () => {
    it('returns only enabled keys', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'active', token: 'tok1', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
          { id: 'k2', name: 'inactive', token: 'tok2', enabled: false, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findEnabled();

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('k1');
    });
  });

  // ── findById ─────────────────────────────────────────────────

  describe('findById', () => {
    it('returns key when id matches', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'key', token: 'tok1', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findById('k1');

      expect(result).not.toBeUndefined();
      expect(result!.name).toBe('key');
    });

    it('returns undefined when id not found', async () => {
      writeSettings(settingsPath, { mcpServers: {}, bearerKeys: [] });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findById('nonexistent');

      expect(result).toBeUndefined();
    });
  });

  // ── findByToken ───────────────────────────────────────────────

  describe('findByToken', () => {
    it('returns key when token matches', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'key', token: 'mcphub_abc123', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findByToken('mcphub_abc123');

      expect(result).not.toBeUndefined();
      expect(result!.id).toBe('k1');
    });

    it('returns undefined when token not found', async () => {
      writeSettings(settingsPath, { mcpServers: {}, bearerKeys: [] });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findByToken('unknown-token');

      expect(result).toBeUndefined();
    });
  });

  // ── findByOwner ───────────────────────────────────────────────

  describe('findByOwner', () => {
    it('returns only user-kind keys owned by the given username', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'alice-key', token: 'tok1', enabled: true, kind: 'user', owner: 'alice', accessType: 'all', allowedGroups: [] },
          { id: 'k2', name: 'bob-key', token: 'tok2', enabled: true, kind: 'user', owner: 'bob', accessType: 'all', allowedGroups: [] },
          { id: 'k3', name: 'sys-key', token: 'tok3', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findByOwner('alice');

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('k1');
    });

    it('returns empty array when owner has no keys', async () => {
      writeSettings(settingsPath, { mcpServers: {}, bearerKeys: [] });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.findByOwner('alice');

      expect(result).toEqual([]);
    });
  });

  // ── create ───────────────────────────────────────────────────

  describe('create', () => {
    it('assigns UUID and persists new key', async () => {
      writeSettings(settingsPath, { mcpServers: {}, bearerKeys: [] });

      const dao = new BearerKeyDaoImpl();
      const created = await dao.create({
        name: 'new-key',
        token: 'mcphub_newtoken',
        enabled: true,
        kind: 'system',
        accessType: 'all',
        allowedGroups: [],
      });

      expect(created.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
      expect(created.name).toBe('new-key');

      const saved = readSettings(settingsPath);
      expect(saved.bearerKeys).toHaveLength(1);
      expect(saved.bearerKeys[0].id).toBe(created.id);
    });

    it('preserves existing keys when adding a new one', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'existing', token: 'tok1', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      await dao.create({ name: 'second', token: 'tok2', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] });

      const saved = readSettings(settingsPath);
      expect(saved.bearerKeys).toHaveLength(2);
    });
  });

  // ── update ───────────────────────────────────────────────────

  describe('update', () => {
    it('updates existing key fields and persists', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'old-name', token: 'tok1', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.update('k1', { name: 'new-name', enabled: false });

      expect(result).not.toBeNull();
      expect(result!.name).toBe('new-name');
      expect(result!.enabled).toBe(false);

      const saved = readSettings(settingsPath);
      expect(saved.bearerKeys[0].name).toBe('new-name');
    });

    it('returns null when id not found', async () => {
      writeSettings(settingsPath, { mcpServers: {}, bearerKeys: [] });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.update('nonexistent', { name: 'x' });

      expect(result).toBeNull();
    });

    it('preserves id and untouched fields after update', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'key', token: 'tok1', enabled: true, kind: 'system', accessType: 'groups', allowedGroups: ['g1'] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.update('k1', { enabled: false });

      expect(result!.id).toBe('k1');
      expect(result!.token).toBe('tok1');
      expect(result!.accessType).toBe('groups');
      expect(result!.allowedGroups).toEqual(['g1']);
    });
  });

  // ── delete ───────────────────────────────────────────────────

  describe('delete', () => {
    it('removes key by id and returns true', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'key', token: 'tok1', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.delete('k1');

      expect(result).toBe(true);

      const saved = readSettings(settingsPath);
      expect(saved.bearerKeys).toHaveLength(0);
    });

    it('returns false when id not found', async () => {
      writeSettings(settingsPath, { mcpServers: {}, bearerKeys: [] });

      const dao = new BearerKeyDaoImpl();
      const result = await dao.delete('nonexistent');

      expect(result).toBe(false);
    });
  });

  // ── deleteByOwner ─────────────────────────────────────────────

  describe('deleteByOwner', () => {
    it('removes all user keys for the owner and returns count', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'alice-1', token: 'tok1', enabled: true, kind: 'user', owner: 'alice', accessType: 'all', allowedGroups: [] },
          { id: 'k2', name: 'alice-2', token: 'tok2', enabled: true, kind: 'user', owner: 'alice', accessType: 'all', allowedGroups: [] },
          { id: 'k3', name: 'bob-key', token: 'tok3', enabled: true, kind: 'user', owner: 'bob', accessType: 'all', allowedGroups: [] },
          { id: 'k4', name: 'sys-key', token: 'tok4', enabled: true, kind: 'system', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const deletedCount = await dao.deleteByOwner('alice');

      expect(deletedCount).toBe(2);

      const saved = readSettings(settingsPath);
      expect(saved.bearerKeys).toHaveLength(2);
      expect(saved.bearerKeys.every((k: any) => k.owner !== 'alice')).toBe(true);
    });

    it('returns 0 when owner has no keys', async () => {
      writeSettings(settingsPath, { mcpServers: {}, bearerKeys: [] });

      const dao = new BearerKeyDaoImpl();
      const deletedCount = await dao.deleteByOwner('nobody');

      expect(deletedCount).toBe(0);
    });

    it('does not delete system keys even if owner field matches', async () => {
      writeSettings(settingsPath, {
        mcpServers: {},
        bearerKeys: [
          { id: 'k1', name: 'sys', token: 'tok1', enabled: true, kind: 'system', owner: 'alice', accessType: 'all', allowedGroups: [] },
        ],
      });

      const dao = new BearerKeyDaoImpl();
      const deletedCount = await dao.deleteByOwner('alice');

      expect(deletedCount).toBe(0);
    });
  });
});
