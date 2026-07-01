import { jest } from '@jest/globals';

// Mocks must be defined before importing the module under test.

const initializeDatabaseMock = jest.fn(async () => undefined);
jest.mock('../db/connection.js', () => ({
  initializeDatabase: initializeDatabaseMock,
}));

const setDaoFactoryMock = jest.fn();
jest.mock('../dao/DaoFactory.js', () => ({
  setDaoFactory: setDaoFactoryMock,
}));

jest.mock('../dao/DatabaseDaoFactory.js', () => ({
  DatabaseDaoFactory: {
    getInstance: jest.fn(() => ({
      /* noop */
    })),
  },
}));

const loadOriginalSettingsMock = jest.fn(() => ({ users: [] }));
jest.mock('../config/index.js', () => ({
  loadOriginalSettings: loadOriginalSettingsMock,
}));

const userRepoCountMock = jest.fn<() => Promise<number>>();
jest.mock('../db/repositories/UserRepository.js', () => ({
  UserRepository: jest.fn().mockImplementation(() => ({
    count: userRepoCountMock,
    exists: jest.fn<() => Promise<boolean>>().mockResolvedValue(true),
    create: jest.fn(),
    findByUsername: jest.fn(),
  })),
}));

const bearerKeyCountMock = jest.fn<() => Promise<number>>();
const bearerKeyCreateMock =
  jest.fn<
    (data: {
      name: string;
      token: string;
      enabled: boolean;
      accessType: string;
      allowedGroups: string[];
      allowedServers: string[];
    }) => Promise<unknown>
  >();
const bearerKeyFindAllMock = jest.fn<() => Promise<unknown[]>>().mockResolvedValue([]);
jest.mock('../db/repositories/BearerKeyRepository.js', () => ({
  BearerKeyRepository: jest.fn().mockImplementation(() => ({
    count: bearerKeyCountMock,
    create: bearerKeyCreateMock,
    findAll: bearerKeyFindAllMock,
  })),
}));

const systemConfigGetMock = jest.fn<() => Promise<any>>();
jest.mock('../db/repositories/SystemConfigRepository.js', () => ({
  SystemConfigRepository: jest.fn().mockImplementation(() => ({
    get: systemConfigGetMock,
    update: jest.fn(),
  })),
}));

jest.mock('../db/repositories/ServerRepository.js', () => ({
  ServerRepository: jest.fn().mockImplementation(() => ({
    exists: jest.fn<() => Promise<boolean>>().mockResolvedValue(true),
    create: jest.fn(),
  })),
}));

jest.mock('../db/repositories/GroupRepository.js', () => ({
  GroupRepository: jest.fn().mockImplementation(() => ({
    existsByName: jest.fn<() => Promise<boolean>>().mockResolvedValue(true),
    create: jest.fn(),
  })),
}));

jest.mock('../db/repositories/UserConfigRepository.js', () => ({
  UserConfigRepository: jest.fn().mockImplementation(() => ({
    update: jest.fn(),
  })),
}));

jest.mock('../db/repositories/BuiltinPromptRepository.js', () => ({
  BuiltinPromptRepository: jest.fn().mockImplementation(() => ({
    findByName: jest.fn().mockResolvedValue({ id: 'existing' }),
    create: jest.fn(),
  })),
}));

jest.mock('../db/repositories/BuiltinResourceRepository.js', () => ({
  BuiltinResourceRepository: jest.fn().mockImplementation(() => ({
    findByUri: jest.fn().mockResolvedValue({ id: 'existing' }),
    create: jest.fn(),
  })),
}));

describe('initializeDatabaseMode legacy bearer auth migration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('skips legacy migration when bearerKeys table already has data', async () => {
    bearerKeyCountMock.mockResolvedValue(2);
    systemConfigGetMock.mockResolvedValue({
      routing: { enableBearerAuth: true, bearerAuthKey: 'db-key' },
    });

    const { initializeDatabaseMode } = await import('./migration.js');
    const ok = await initializeDatabaseMode();

    expect(ok).toBe(true);
    expect(initializeDatabaseMock).toHaveBeenCalled();
    // migrateToDatabase() now always runs (each domain guards its own idempotency),
    // so the JSON settings file is read regardless of existing user count.
    expect(loadOriginalSettingsMock).toHaveBeenCalled();
    expect(systemConfigGetMock).not.toHaveBeenCalled();
    expect(bearerKeyCreateMock).not.toHaveBeenCalled();
  });

  it('migrates legacy routing bearerAuthKey into bearerKeys when users exist and keys table is empty', async () => {
    bearerKeyCountMock.mockResolvedValue(0);
    systemConfigGetMock.mockResolvedValue({
      routing: { enableBearerAuth: true, bearerAuthKey: 'db-key' },
    });

    const { initializeDatabaseMode } = await import('./migration.js');
    const ok = await initializeDatabaseMode();

    expect(ok).toBe(true);
    expect(loadOriginalSettingsMock).toHaveBeenCalled();
    expect(systemConfigGetMock).toHaveBeenCalledTimes(1);
    expect(bearerKeyCreateMock).toHaveBeenCalledTimes(1);
    expect(bearerKeyCreateMock).toHaveBeenCalledWith({
      name: 'default',
      token: 'db-key',
      enabled: true,
      kind: 'system',
      accessType: 'all',
      allowedGroups: [],
    });
  });

  it('does not migrate when routing has no bearerAuthKey', async () => {
    bearerKeyCountMock.mockResolvedValue(0);
    systemConfigGetMock.mockResolvedValue({
      routing: { enableBearerAuth: true, bearerAuthKey: '   ' },
    });

    const { initializeDatabaseMode } = await import('./migration.js');
    const ok = await initializeDatabaseMode();

    expect(ok).toBe(true);
    expect(loadOriginalSettingsMock).toHaveBeenCalled();
    expect(systemConfigGetMock).toHaveBeenCalledTimes(1);
    expect(bearerKeyCreateMock).not.toHaveBeenCalled();
  });
});
