import { getMcpSettingsJson } from '../../src/controllers/configController.js';
import * as DaoFactory from '../../src/dao/DaoFactory.js';
import { Request, Response } from 'express';

jest.mock('../../src/dao/DaoFactory.js');

describe('ConfigController - getMcpSettingsJson', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockJson: jest.Mock;
  let mockStatus: jest.Mock;
  let mockServerDao: { findById: jest.Mock; findAll: jest.Mock };
  let mockUserDao: { findAll: jest.Mock };
  let mockGroupDao: { findAll: jest.Mock };
  let mockSystemConfigDao: { get: jest.Mock };
  let mockBearerKeyDao: { findAll: jest.Mock };

  beforeEach(() => {
    jest.clearAllMocks();

    mockJson = jest.fn();
    mockStatus = jest.fn().mockReturnThis();
    mockRequest = {
      query: {},
      user: { username: 'admin', isAdmin: true },
    } as Partial<Request> & { user: { username: string; isAdmin: boolean } };
    mockResponse = {
      json: mockJson,
      status: mockStatus,
    };

    mockServerDao = {
      findById: jest.fn(),
      findAll: jest.fn(),
    };
    mockUserDao = { findAll: jest.fn() };
    mockGroupDao = { findAll: jest.fn() };
    mockSystemConfigDao = { get: jest.fn() };
    mockBearerKeyDao = { findAll: jest.fn() };

    // Wire DaoFactory convenience functions to our mocks
    (DaoFactory.getServerDao as unknown as jest.Mock).mockReturnValue(mockServerDao);
    (DaoFactory.getUserDao as unknown as jest.Mock).mockReturnValue(mockUserDao);
    (DaoFactory.getGroupDao as unknown as jest.Mock).mockReturnValue(mockGroupDao);
    (DaoFactory.getSystemConfigDao as unknown as jest.Mock).mockReturnValue(mockSystemConfigDao);
    (DaoFactory.getBearerKeyDao as unknown as jest.Mock).mockReturnValue(mockBearerKeyDao);
  });

  it('should reject full settings export for non-admin users', async () => {
    mockRequest = {
      query: {},
      user: { username: 'regular-user', isAdmin: false },
    } as Partial<Request> & { user: { username: string; isAdmin: boolean } };

    await getMcpSettingsJson(mockRequest as Request, mockResponse as Response);

    expect(mockStatus).toHaveBeenCalledWith(403);
    expect(mockJson).toHaveBeenCalledWith({
      success: false,
      message: 'Admin privileges required',
    });
    expect(mockUserDao.findAll).not.toHaveBeenCalled();
    expect(mockBearerKeyDao.findAll).not.toHaveBeenCalled();
  });

  it('should redact secrets from full settings export', async () => {
    mockServerDao.findAll.mockResolvedValue([]);
    mockUserDao.findAll.mockResolvedValue([
      { username: 'admin', password: '$2b$hash', isAdmin: true },
    ]);
    mockGroupDao.findAll.mockResolvedValue([]);
    mockSystemConfigDao.get.mockResolvedValue({});
    mockBearerKeyDao.findAll.mockResolvedValue([
      { id: 'key-1', name: 'key', token: 'bearer-token', enabled: true, accessType: 'all' },
    ]);

    await getMcpSettingsJson(mockRequest as Request, mockResponse as Response);

    expect(mockJson).toHaveBeenCalledWith({
      success: true,
      data: {
        mcpServers: {},
        users: [{ username: 'admin', isAdmin: true }],
        groups: [],
        systemConfig: {},
        bearerKeys: [{ id: 'key-1', name: 'key', enabled: true, accessType: 'all' }],
      },
    });
  });

  describe('Individual Server Export', () => {
    it('should return individual server configuration when serverName is specified', async () => {
      const serverConfig = {
        name: 'test-server',
        command: 'test',
        args: ['--test'],
        env: {
          TEST_VAR: 'test-value',
        },
      };

      mockRequest.query = { serverName: 'test-server' };
      mockServerDao.findById.mockResolvedValue(serverConfig);

      await getMcpSettingsJson(mockRequest as Request, mockResponse as Response);

      expect(mockServerDao.findById).toHaveBeenCalledWith('test-server');
      expect(mockJson).toHaveBeenCalledWith({
        success: true,
        data: {
          mcpServers: {
            'test-server': {
              command: 'test',
              args: ['--test'],
              env: {
                TEST_VAR: 'test-value',
              },
            },
          },
        },
      });
    });

    it('should return 404 when server does not exist', async () => {
      mockRequest.query = { serverName: 'non-existent-server' };
      mockServerDao.findById.mockResolvedValue(null);

      await getMcpSettingsJson(mockRequest as Request, mockResponse as Response);

      expect(mockServerDao.findById).toHaveBeenCalledWith('non-existent-server');
      expect(mockStatus).toHaveBeenCalledWith(404);
      expect(mockJson).toHaveBeenCalledWith({
        success: false,
        message: "Server 'non-existent-server' not found",
      });
    });

    it('should remove null values from server configuration', async () => {
      const serverConfig = {
        name: 'test-server',
        command: 'test',
        args: ['--test'],
        url: null,
        env: null,
        headers: null,
        options: {
          timeout: 30,
          retries: null,
        },
      };

      mockRequest.query = { serverName: 'test-server' };
      mockServerDao.findById.mockResolvedValue(serverConfig);

      await getMcpSettingsJson(mockRequest as Request, mockResponse as Response);

      expect(mockJson).toHaveBeenCalledWith({
        success: true,
        data: {
          mcpServers: {
            'test-server': {
              command: 'test',
              args: ['--test'],
              options: {
                timeout: 30,
              },
            },
          },
        },
      });
    });
  });

  describe('Error Handling', () => {
    it('should handle errors gracefully and return 500', async () => {
      mockServerDao.findAll.mockRejectedValue(new Error('boom'));
      mockUserDao.findAll.mockResolvedValue([]);
      mockGroupDao.findAll.mockResolvedValue([]);
      mockSystemConfigDao.get.mockResolvedValue({});
      mockBearerKeyDao.findAll.mockResolvedValue([]);

      await getMcpSettingsJson(mockRequest as Request, mockResponse as Response);

      expect(mockStatus).toHaveBeenCalledWith(500);
      expect(mockJson).toHaveBeenCalledWith({
        success: false,
        message: 'Failed to get MCP settings',
      });
    });
  });
});
