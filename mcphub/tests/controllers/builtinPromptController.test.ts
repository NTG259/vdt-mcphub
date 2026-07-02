import { Request, Response } from 'express';

const mockPromptDao = {
  findAll: jest.fn(),
  findEnabled: jest.fn(),
  findById: jest.fn(),
  findByName: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

const mockResourceDao = {
  findAll: jest.fn(),
  findEnabled: jest.fn(),
  findById: jest.fn(),
  findByUri: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

jest.mock('../../src/dao/index.js', () => ({
  getBuiltinPromptDao: () => mockPromptDao,
  getBuiltinResourceDao: () => mockResourceDao,
}));

import {
  createBuiltinPrompt,
  updateBuiltinPrompt,
  deleteBuiltinPrompt,
  listBuiltinPrompts,
  getBuiltinPrompt,
} from '../../src/controllers/builtinPromptController.js';

function mockReq(overrides: Partial<Request> = {}): Request {
  return {
    params: {},
    body: {},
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
});

describe('createBuiltinPrompt', () => {
  it('should allow a non-admin to create their own private prompt', async () => {
    mockPromptDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({ body: { name: 'test', template: 'x' } });
    (req as any).user = { username: 'user1', isAdmin: false };
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(mockPromptDao.create).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'user1', visibility: 'private' }),
    );
  });

  it('should require authentication', async () => {
    const req = mockReq({ body: { name: 'test', template: 'x' } });
    (req as any).user = undefined;
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('should require name and template', async () => {
    const req = mockReq({ body: { description: 'only desc' } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should reject invalid type', async () => {
    const req = mockReq({ body: { name: 'test', template: 'x', type: 'invalid' } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should require title for skill type', async () => {
    const req = mockReq({ body: { name: 'test', template: 'x', type: 'skill' } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should validate resource URIs exist', async () => {
    mockResourceDao.findByUri.mockResolvedValue(null);
    const req = mockReq({
      body: {
        name: 'test',
        title: 'Test',
        template: 'x',
        type: 'skill',
        resources: ['resource://nonexistent'],
      },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should normalize tags', async () => {
    mockPromptDao.create.mockResolvedValue({
      id: 'uuid', name: 'test', template: 'x', type: 'template', tags: ['backend', 'testing'], enabled: true,
    });
    const req = mockReq({
      body: { name: 'test', template: 'x', tags: ['  Backend ', 'TESTING', 'backend'] },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(mockPromptDao.create).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ['backend', 'testing'] }),
    );
  });

  it('should create skill with all fields', async () => {
    mockResourceDao.findByUri.mockResolvedValue({ uri: 'resource://test', enabled: true });
    mockPromptDao.create.mockResolvedValue({
      id: 'uuid', name: 'my-skill', title: 'My Skill', type: 'skill',
      resources: ['resource://test'], tags: ['testing'], enabled: false,
    });
    const req = mockReq({
      body: {
        name: 'my-skill', title: 'My Skill', description: 'desc', template: 'do stuff',
        type: 'skill', resources: ['resource://test'], tags: ['testing'], enabled: false,
      },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('should return 409 for duplicate name', async () => {
    mockPromptDao.create.mockRejectedValue(new Error("Builtin prompt with name 'test' already exists"));
    const req = mockReq({ body: { name: 'test', template: 'x' } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
  });

  // --- Issue #1: Skill defaults to disabled ---
  it('should default enabled=false for type=skill when enabled not provided', async () => {
    mockResourceDao.findByUri.mockResolvedValue({ uri: 'resource://test', enabled: true });
    mockPromptDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({
      body: { name: 'my-skill', title: 'My Skill', template: 'do stuff', type: 'skill' },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(mockPromptDao.create).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('should default enabled=true for type=template when enabled not provided', async () => {
    mockPromptDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({
      body: { name: 'my-tpl', template: 'do stuff', type: 'template' },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(mockPromptDao.create).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true }),
    );
  });

  // --- Issue #4: Reject unknown fields (whitelist) ---
  it('should not pass unknown fields to DAO', async () => {
    mockPromptDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({
      body: { name: 'test', template: 'x', group: 'unexpected', unknownField: true, createdAt: 'fake' },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    const daoArg = mockPromptDao.create.mock.calls[0][0];
    expect(daoArg).not.toHaveProperty('group');
    expect(daoArg).not.toHaveProperty('unknownField');
    expect(daoArg).not.toHaveProperty('createdAt');
  });

  // --- Issue #5: slug validation ---
  it('should reject non-slug name', async () => {
    const req = mockReq({ body: { name: 'My Skill Name!', template: 'x' } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('should reject name starting with hyphen', async () => {
    const req = mockReq({ body: { name: '-test', template: 'x' } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should reject whitespace-only template', async () => {
    const req = mockReq({ body: { name: 'test', template: '   ' } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should reject duplicate argument names', async () => {
    const req = mockReq({
      body: {
        name: 'test', template: 'x',
        arguments: [{ name: 'repo', required: true }, { name: 'repo', required: false }],
      },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('duplicate') }),
    );
  });

  it('should reject argument with empty name', async () => {
    const req = mockReq({
      body: { name: 'test', template: 'x', arguments: [{ name: '', required: true }] },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should reject non-array tags with 400', async () => {
    const req = mockReq({
      body: { name: 'test', template: 'x', tags: 'not-array' },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should deduplicate resource URIs', async () => {
    mockResourceDao.findByUri.mockResolvedValue({ uri: 'resource://test', enabled: true });
    mockPromptDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({
      body: {
        name: 'test', title: 'T', template: 'x', type: 'skill',
        resources: ['resource://test', 'resource://test'],
      },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    const daoArg = mockPromptDao.create.mock.calls[0][0];
    expect(daoArg.resources).toEqual(['resource://test']);
  });

  // --- Section 5.1: enabled must be boolean ---
  it('should reject enabled as string with 400', async () => {
    const req = mockReq({ body: { name: 'test', template: 'x', enabled: 'false' } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('should reject enabled as number with 400', async () => {
    const req = mockReq({ body: { name: 'test', template: 'x', enabled: 1 } });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  // --- Section 5.2: tags items must all be strings ---
  it('should reject tags with non-string elements with 400', async () => {
    const req = mockReq({
      body: { name: 'test', template: 'x', tags: ['testing', 123] },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  // --- Section 5.3: description must be string or null ---
  it('should reject description as object with 400', async () => {
    const req = mockReq({
      body: { name: 'test', template: 'x', description: { unexpected: true } },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  // --- Section 5.4: argument fields must match expected types ---
  it('should reject argument with non-boolean required field', async () => {
    const req = mockReq({
      body: {
        name: 'test', template: 'x',
        arguments: [{ name: 'repo', required: 'yes' }],
      },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('should reject argument with non-string description field', async () => {
    const req = mockReq({
      body: {
        name: 'test', template: 'x',
        arguments: [{ name: 'repo', description: 123 }],
      },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should reject argument with non-string title field', async () => {
    const req = mockReq({
      body: {
        name: 'test', template: 'x',
        arguments: [{ name: 'repo', title: true }],
      },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  // --- Section 5.5: resource URIs must be non-empty after trim ---
  it('should reject empty resource URI with 400', async () => {
    const req = mockReq({
      body: { name: 'test', template: 'x', resources: [''] },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('should reject whitespace-only resource URI with 400', async () => {
    const req = mockReq({
      body: { name: 'test', template: 'x', resources: ['  '] },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('should trim whitespace from resource URIs before lookup', async () => {
    mockResourceDao.findByUri.mockResolvedValue({ uri: 'resource://testing/env', enabled: true });
    mockPromptDao.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));
    const req = mockReq({
      body: {
        name: 'test', title: 'T', template: 'x', type: 'skill',
        resources: ['  resource://testing/env  '],
      },
    });
    const res = mockRes();
    await createBuiltinPrompt(req, res);
    expect(mockResourceDao.findByUri).toHaveBeenCalledWith('resource://testing/env');
    expect(res.status).toHaveBeenCalledWith(201);
  });
});

describe('updateBuiltinPrompt', () => {
  it('should reject a non-owner, non-admin from updating', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'original', owner: 'someone-else', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { title: 'New' } });
    (req as any).user = { username: 'user1', isAdmin: false };
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('should allow the owner to update their own prompt', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'original', owner: 'user1', template: 'x', enabled: true });
    mockPromptDao.update.mockResolvedValue({ id: 'uuid', name: 'original', owner: 'user1', title: 'New', template: 'x', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { title: 'New' } });
    (req as any).user = { username: 'user1', isAdmin: false };
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('should reject immutable name change', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'original' });
    const req = mockReq({ params: { id: 'uuid' }, body: { name: 'changed' } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'FIELD_IMMUTABLE' }));
  });

  it('should allow sending same name', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'same', template: 'x', enabled: true });
    mockPromptDao.update.mockResolvedValue({ id: 'uuid', name: 'same', template: 'x', title: 'Updated', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { name: 'same', title: 'Updated' } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('should validate resource URIs on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: false });
    mockResourceDao.findByUri.mockResolvedValue(null);
    const req = mockReq({ params: { id: 'uuid' }, body: { resources: ['resource://nonexistent'] } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  // --- Issue #3: Clear optional fields ---
  it('should accept null to clear description', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', description: 'old', enabled: true });
    mockPromptDao.update.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { description: null } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(mockPromptDao.update).toHaveBeenCalledWith('uuid', expect.objectContaining({ description: null }));
  });

  it('should accept null to clear arguments', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', arguments: [{ name: 'a' }], enabled: true });
    mockPromptDao.update.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { arguments: null } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(mockPromptDao.update).toHaveBeenCalledWith('uuid', expect.objectContaining({ arguments: null }));
  });

  it('should accept empty array to clear resources', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', resources: ['resource://old'], enabled: false });
    mockPromptDao.update.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', resources: [], enabled: false });
    const req = mockReq({ params: { id: 'uuid' }, body: { resources: [] } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(mockPromptDao.update).toHaveBeenCalledWith('uuid', expect.objectContaining({ resources: [] }));
  });

  it('should accept null to clear tags', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', tags: ['old'], enabled: true });
    mockPromptDao.update.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { tags: null } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(mockPromptDao.update).toHaveBeenCalledWith('uuid', expect.objectContaining({ tags: null }));
  });

  // --- Issue #4: Unknown fields not passed ---
  it('should not pass unknown fields to DAO on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    mockPromptDao.update.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({
      params: { id: 'uuid' },
      body: { title: 'New', group: 'unexpected', createdAt: 'fake' },
    });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    const daoArg = mockPromptDao.update.mock.calls[0][1];
    expect(daoArg).not.toHaveProperty('group');
    expect(daoArg).not.toHaveProperty('createdAt');
    expect(daoArg).toHaveProperty('title', 'New');
  });

  it('should reject whitespace-only template on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { template: '   ' } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  // --- Section 5.1: enabled must be boolean ---
  it('should reject enabled as string on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: false });
    const req = mockReq({ params: { id: 'uuid' }, body: { enabled: 'true' } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  // --- Section 5.2: tags items must all be strings on update ---
  it('should reject tags with non-string elements on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { tags: ['valid', 99] } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  // --- Section 5.3: description must be string or null on update ---
  it('should reject description as object on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { description: { bad: true } } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('should reject description as number on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({ params: { id: 'uuid' }, body: { description: 42 } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  // --- Section 5.4: argument fields strict type on update ---
  it('should reject argument with non-boolean required on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: true });
    const req = mockReq({
      params: { id: 'uuid' },
      body: { arguments: [{ name: 'repo', required: 'yes' }] },
    });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  // --- Section 5.5: resource URI empty/whitespace on update ---
  it('should reject empty resource URI on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: false });
    const req = mockReq({ params: { id: 'uuid' }, body: { resources: [''] } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('should trim whitespace from resource URIs on update', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: false });
    mockResourceDao.findByUri.mockResolvedValue({ uri: 'resource://env', enabled: true });
    mockPromptDao.update.mockResolvedValue({ id: 'uuid', name: 'test', template: 'x', enabled: false });
    const req = mockReq({ params: { id: 'uuid' }, body: { resources: ['  resource://env  '] } });
    const res = mockRes();
    await updateBuiltinPrompt(req, res);
    expect(mockResourceDao.findByUri).toHaveBeenCalledWith('resource://env');
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});

describe('deleteBuiltinPrompt', () => {
  it('should reject a non-owner, non-admin from deleting', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', owner: 'someone-else' });
    const req = mockReq({ params: { id: 'uuid' } });
    (req as any).user = { username: 'user1', isAdmin: false };
    const res = mockRes();
    await deleteBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('should return 404 if not found', async () => {
    mockPromptDao.findById.mockResolvedValue(null);
    const req = mockReq({ params: { id: 'nonexistent' } });
    const res = mockRes();
    await deleteBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('should delete successfully', async () => {
    mockPromptDao.findById.mockResolvedValue({ id: 'uuid', name: 'test', owner: 'admin' });
    mockPromptDao.delete.mockResolvedValue(true);
    const req = mockReq({ params: { id: 'uuid' } });
    const res = mockRes();
    await deleteBuiltinPrompt(req, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});

describe('listBuiltinPrompts', () => {
  it('should return all prompts', async () => {
    mockPromptDao.findAll.mockResolvedValue([
      { id: '1', name: 'a', template: 'x', type: 'skill' },
      { id: '2', name: 'b', template: 'y', type: 'template' },
    ]);
    const req = mockReq();
    const res = mockRes();
    await listBuiltinPrompts(req, res);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, data: expect.arrayContaining([expect.objectContaining({ type: 'skill' })]) }),
    );
  });
});

describe('getBuiltinPrompt', () => {
  it('should return 404 for missing prompt', async () => {
    mockPromptDao.findById.mockResolvedValue(null);
    const req = mockReq({ params: { id: 'nonexistent' } });
    const res = mockRes();
    await getBuiltinPrompt(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
