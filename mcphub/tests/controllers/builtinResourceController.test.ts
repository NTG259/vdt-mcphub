import { Request, Response } from 'express';

const mockResourceDao = {
  findAll: jest.fn(),
  findEnabled: jest.fn(),
  findById: jest.fn(),
  findByUri: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

const mockPromptDao = {
  findAll: jest.fn(),
  findEnabled: jest.fn(),
  findById: jest.fn(),
  findByName: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

jest.mock('../../src/dao/index.js', () => ({
  getBuiltinResourceDao: () => mockResourceDao,
  getBuiltinPromptDao: () => mockPromptDao,
}));

jest.mock('../../src/services/mcpService.js', () => ({
  handleReadResourceRequest: jest.fn(),
}));

import {
  listBuiltinResources,
  getBuiltinResource,
  createBuiltinResource,
  updateBuiltinResource,
  deleteBuiltinResource,
  readResource,
} from '../../src/controllers/builtinResourceController.js';

function mockReq(overrides: Partial<Request> = {}): Request {
  return {
    params: {},
    body: {},
    query: {},
    user: { username: 'admin', isAdmin: true },
    ...overrides,
  } as any;
}

function mockRes(): Response {
  const res: any = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res as Response;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPromptDao.findAll.mockResolvedValue([]);
});

// ─── listBuiltinResources ────────────────────────────────────────────────────

describe('listBuiltinResources', () => {
  it('redacts sensitive content for admin in list (admin reads secret via detail/read only)', async () => {
    mockResourceDao.findAll.mockResolvedValue([
      { id: '1', uri: 'resource://public', content: 'public data', sensitive: false, enabled: true },
      { id: '2', uri: 'resource://secret', content: 'password=secret123', sensitive: true, enabled: true },
    ]);
    const req = mockReq();
    const res = mockRes();
    await listBuiltinResources(req, res);

    const items = (res.json as jest.Mock).mock.calls[0][0].data;
    const secretItem = items.find((r: any) => r.uri === 'resource://secret');
    expect(secretItem.content).toBeUndefined();
    expect(secretItem.contentRedacted).toBe(true);
  });

  it('redacts content for sensitive resources when requested by non-admin', async () => {
    mockResourceDao.findAll.mockResolvedValue([
      { id: '1', uri: 'resource://public', content: 'public data', sensitive: false, enabled: true },
      { id: '2', uri: 'resource://secret', content: 'password=secret123', sensitive: true, enabled: true },
    ]);
    const req = mockReq({ user: { username: 'user1', isAdmin: false } } as any);
    const res = mockRes();
    await listBuiltinResources(req, res);

    const response = (res.json as jest.Mock).mock.calls[0][0];
    const items = response.data;
    const publicItem = items.find((r: any) => r.uri === 'resource://public');
    const secretItem = items.find((r: any) => r.uri === 'resource://secret');

    expect(publicItem.content).toBe('public data');
    expect(secretItem.content).toBeUndefined();
    expect(secretItem.contentRedacted).toBe(true);
  });

  it('returns non-sensitive content to non-admin', async () => {
    mockResourceDao.findAll.mockResolvedValue([
      { id: '1', uri: 'resource://readme', content: 'readme text', sensitive: false, enabled: true },
    ]);
    const req = mockReq({ user: { username: 'user1', isAdmin: false } } as any);
    const res = mockRes();
    await listBuiltinResources(req, res);

    const response = (res.json as jest.Mock).mock.calls[0][0];
    expect(response.data[0].content).toBe('readme text');
    expect(response.data[0].contentRedacted).toBeUndefined();
  });
});

// ─── getBuiltinResource ──────────────────────────────────────────────────────

describe('getBuiltinResource', () => {
  it('returns 404 for unknown id', async () => {
    mockResourceDao.findById.mockResolvedValue(null);
    const req = mockReq({ params: { id: 'missing' } });
    const res = mockRes();
    await getBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('returns full content to admin for sensitive resource', async () => {
    mockResourceDao.findById.mockResolvedValue({
      id: '1', uri: 'resource://secret', content: 'ssh-password=abc', sensitive: true, enabled: true,
    });
    const req = mockReq({ params: { id: '1' } });
    const res = mockRes();
    await getBuiltinResource(req, res);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ content: 'ssh-password=abc' }) }),
    );
  });

  it('redacts content for non-admin on sensitive resource', async () => {
    mockResourceDao.findById.mockResolvedValue({
      id: '1', uri: 'resource://secret', content: 'ssh-password=abc', sensitive: true, enabled: true,
    });
    const req = mockReq({ params: { id: '1' }, user: { username: 'user1', isAdmin: false } } as any);
    const res = mockRes();
    await getBuiltinResource(req, res);

    const data = (res.json as jest.Mock).mock.calls[0][0].data;
    expect(data.content).toBeUndefined();
    expect(data.contentRedacted).toBe(true);
  });

  it('returns full content to non-admin for non-sensitive resource', async () => {
    mockResourceDao.findById.mockResolvedValue({
      id: '1', uri: 'resource://docs', content: 'readme', sensitive: false, enabled: true,
    });
    const req = mockReq({ params: { id: '1' }, user: { username: 'user1', isAdmin: false } } as any);
    const res = mockRes();
    await getBuiltinResource(req, res);
    expect((res.json as jest.Mock).mock.calls[0][0].data.content).toBe('readme');
  });
});

// ─── createBuiltinResource ───────────────────────────────────────────────────

describe('createBuiltinResource', () => {
  it('allows a non-admin to create their own static, non-sensitive resource', async () => {
    mockResourceDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({ body: { uri: 'resource://x', content: 'x' }, user: { username: 'u', isAdmin: false } } as any);
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(mockResourceDao.create).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'u', visibility: 'private' }),
    );
  });

  it('rejects a non-admin creating a sensitive resource', async () => {
    const req = mockReq({
      body: { uri: 'resource://x', content: 'x', sensitive: true },
      user: { username: 'u', isAdmin: false },
    } as any);
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'FORBIDDEN' }));
  });

  it('rejects a non-admin creating a safety-type resource', async () => {
    const req = mockReq({
      body: { uri: 'resource://x', content: 'x', type: 'safety' },
      user: { username: 'u', isAdmin: false },
    } as any);
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'FORBIDDEN' }));
  });

  it('requires uri', async () => {
    const req = mockReq({ body: { content: 'x' } });
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('requires content', async () => {
    const req = mockReq({ body: { uri: 'resource://x' } });
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('rejects invalid type', async () => {
    const req = mockReq({ body: { uri: 'resource://x', content: 'x', type: 'unknown' } });
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('rejects non-boolean enabled', async () => {
    const req = mockReq({ body: { uri: 'resource://x', content: 'x', enabled: 'yes' } });
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('rejects non-boolean sensitive', async () => {
    const req = mockReq({ body: { uri: 'resource://x', content: 'x', sensitive: 'true' } });
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('creates resource with sensitive=true and type=safety', async () => {
    mockResourceDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({
      body: {
        uri: 'resource://testing/env',
        name: 'Test Env',
        content: 'SSH_PASSWORD=secret',
        type: 'safety',
        sensitive: true,
        enabled: true,
      },
    });
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(mockResourceDao.create).toHaveBeenCalledWith(
      expect.objectContaining({ sensitive: true, type: 'safety' }),
    );
  });

  it('defaults type to static and sensitive to false', async () => {
    mockResourceDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({ body: { uri: 'resource://docs', content: 'readme' } });
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(mockResourceDao.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'static', sensitive: false }),
    );
  });

  it('returns 409 for duplicate URI', async () => {
    mockResourceDao.create.mockRejectedValue(new Error("Builtin resource with URI 'resource://x' already exists"));
    const req = mockReq({ body: { uri: 'resource://x', content: 'x' } });
    const res = mockRes();
    await createBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'DUPLICATE_URI' }));
  });
});

// ─── updateBuiltinResource ───────────────────────────────────────────────────

describe('updateBuiltinResource', () => {
  it('requires admin', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://x', content: 'x', enabled: true });
    const req = mockReq({ params: { id: '1' }, body: { name: 'New' }, user: { username: 'u', isAdmin: false } } as any);
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('returns 404 if not found', async () => {
    mockResourceDao.findById.mockResolvedValue(null);
    const req = mockReq({ params: { id: 'missing' }, body: { name: 'x' } });
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('rejects URI change with FIELD_IMMUTABLE', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://original', content: 'x', enabled: true });
    const req = mockReq({ params: { id: '1' }, body: { uri: 'resource://changed' } });
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'FIELD_IMMUTABLE' }));
  });

  it('allows sending the same URI', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://same', content: 'x', enabled: true });
    mockResourceDao.update.mockResolvedValue({ id: '1', uri: 'resource://same', content: 'x', enabled: true, name: 'Updated' });
    const req = mockReq({ params: { id: '1' }, body: { uri: 'resource://same', name: 'Updated' } });
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('allows disabling a resource even when an enabled skill references it', async () => {
    // Disabling is safe at runtime: TestSessionService.loadResources() and
    // handleListResourcesRequest already skip disabled resources when a skill runs.
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://env', content: 'x', enabled: true });
    mockPromptDao.findAll.mockResolvedValue([
      { name: 'my-skill', enabled: true, resources: ['resource://env'] },
    ]);
    mockResourceDao.update.mockResolvedValue({ id: '1', uri: 'resource://env', content: 'x', enabled: false });
    const req = mockReq({ params: { id: '1' }, body: { enabled: false } });
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('allows disabling resource referenced only by disabled skills', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://env', content: 'x', enabled: true });
    mockPromptDao.findAll.mockResolvedValue([
      { name: 'draft-skill', enabled: false, resources: ['resource://env'] },
    ]);
    mockResourceDao.update.mockResolvedValue({ id: '1', uri: 'resource://env', content: 'x', enabled: false });
    const req = mockReq({ params: { id: '1' }, body: { enabled: false } });
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('rejects non-boolean enabled on update', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://x', content: 'x', enabled: true });
    const req = mockReq({ params: { id: '1' }, body: { enabled: 'false' } });
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('rejects non-boolean sensitive on update', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://x', content: 'x', enabled: true });
    const req = mockReq({ params: { id: '1' }, body: { sensitive: 'yes' } });
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('updates sensitive and type fields', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://x', content: 'x', enabled: true, sensitive: false, type: 'static' });
    mockResourceDao.update.mockResolvedValue({ id: '1', uri: 'resource://x', content: 'x', enabled: true, sensitive: true, type: 'safety' });
    const req = mockReq({ params: { id: '1' }, body: { sensitive: true, type: 'safety' } });
    const res = mockRes();
    await updateBuiltinResource(req, res);
    expect(mockResourceDao.update).toHaveBeenCalledWith('1', expect.objectContaining({ sensitive: true, type: 'safety' }));
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});

// ─── deleteBuiltinResource ───────────────────────────────────────────────────

describe('deleteBuiltinResource', () => {
  it('requires admin', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://x', content: 'x' });
    const req = mockReq({ params: { id: '1' }, user: { username: 'u', isAdmin: false } } as any);
    const res = mockRes();
    await deleteBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('returns 404 if resource not found', async () => {
    mockResourceDao.findById.mockResolvedValue(null);
    const req = mockReq({ params: { id: 'missing' } });
    const res = mockRes();
    await deleteBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('blocks delete when any skill (including disabled) references the resource', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://env', content: 'x', enabled: true });
    mockPromptDao.findAll.mockResolvedValue([
      { name: 'draft-skill', enabled: false, resources: ['resource://env'] },
    ]);
    const req = mockReq({ params: { id: '1' } });
    const res = mockRes();
    await deleteBuiltinResource(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'RESOURCE_IN_USE',
        details: expect.objectContaining({ skills: ['draft-skill'] }),
      }),
    );
  });

  it('deletes when no skill references the resource', async () => {
    mockResourceDao.findById.mockResolvedValue({ id: '1', uri: 'resource://orphan', content: 'x', enabled: true });
    mockPromptDao.findAll.mockResolvedValue([]);
    mockResourceDao.delete.mockResolvedValue(true);
    const req = mockReq({ params: { id: '1' } });
    const res = mockRes();
    await deleteBuiltinResource(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    expect(mockResourceDao.delete).toHaveBeenCalledWith('1');
  });
});

// ─── readResource ────────────────────────────────────────────────────────────

describe('readResource', () => {
  it('returns 400 if uri not provided', async () => {
    const req = mockReq({ body: {} });
    const res = mockRes();
    await readResource(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('blocks non-admin from reading sensitive resource content', async () => {
    mockResourceDao.findByUri.mockResolvedValue({ id: '1', uri: 'resource://secret', content: 'ssh-password=abc', sensitive: true });
    const req = mockReq({ body: { uri: 'resource://secret' }, user: { username: 'u', isAdmin: false } } as any);
    const res = mockRes();
    await readResource(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'FORBIDDEN' }));
  });

  it('allows admin to read sensitive resource content', async () => {
    const { handleReadResourceRequest } = await import('../../src/services/mcpService.js');
    (handleReadResourceRequest as jest.Mock).mockResolvedValue({ contents: [{ text: 'ssh-password=abc' }] });
    mockResourceDao.findByUri.mockResolvedValue({ id: '1', uri: 'resource://secret', content: 'ssh-password=abc', sensitive: true });
    const req = mockReq({ body: { uri: 'resource://secret' } });
    const res = mockRes();
    await readResource(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('allows any user to read non-sensitive resource', async () => {
    const { handleReadResourceRequest } = await import('../../src/services/mcpService.js');
    (handleReadResourceRequest as jest.Mock).mockResolvedValue({ contents: [{ text: 'readme' }] });
    mockResourceDao.findByUri.mockResolvedValue({ id: '1', uri: 'resource://docs', content: 'readme', sensitive: false });
    const req = mockReq({ body: { uri: 'resource://docs' }, user: { username: 'u', isAdmin: false } } as any);
    const res = mockRes();
    await readResource(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});
