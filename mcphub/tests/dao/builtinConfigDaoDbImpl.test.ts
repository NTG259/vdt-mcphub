const mockPromptRepository = {
  findAll: jest.fn(),
  findEnabled: jest.fn(),
  findById: jest.fn(),
  findByName: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

const mockResourceRepository = {
  findAll: jest.fn(),
  findEnabled: jest.fn(),
  findById: jest.fn(),
  findByUri: jest.fn(),
  findByUris: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

jest.mock('../../src/db/repositories/BuiltinPromptRepository.js', () => ({
  BuiltinPromptRepository: jest.fn().mockImplementation(() => mockPromptRepository),
}));

jest.mock('../../src/db/repositories/BuiltinResourceRepository.js', () => ({
  BuiltinResourceRepository: jest.fn().mockImplementation(() => mockResourceRepository),
}));

import { BuiltinPromptDaoDbImpl } from '../../src/dao/BuiltinPromptDaoDbImpl.js';
import { BuiltinResourceDaoDbImpl } from '../../src/dao/BuiltinResourceDaoDbImpl.js';

describe('BuiltinPromptDaoDbImpl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should create prompt in database repository', async () => {
    const dao = new BuiltinPromptDaoDbImpl();
    mockPromptRepository.findByName.mockResolvedValue(null);
    mockPromptRepository.create.mockResolvedValue({
      id: 'prompt-1',
      name: 'summarize',
      title: 'Summarize',
      description: 'Summarize text',
      template: 'Please summarize: {{text}}',
      arguments: [{ name: 'text', required: true }],
      enabled: true,
    });

    const created = await dao.create({
      name: 'summarize',
      title: 'Summarize',
      description: 'Summarize text',
      template: 'Please summarize: {{text}}',
      arguments: [{ name: 'text', required: true }],
      enabled: true,
    });

    expect(mockPromptRepository.findByName).toHaveBeenCalledWith('summarize');
    expect(mockPromptRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'summarize',
        template: 'Please summarize: {{text}}',
        enabled: true,
      }),
    );
    expect(created.id).toBe('prompt-1');
  });

  it('should reject duplicate prompt name', async () => {
    const dao = new BuiltinPromptDaoDbImpl();
    mockPromptRepository.findByName.mockResolvedValue({ id: 'existing', name: 'summarize' });

    await expect(
      dao.create({
        name: 'summarize',
        template: 'x',
      }),
    ).rejects.toThrow("Builtin prompt with name 'summarize' already exists");
  });

  it('should create skill with type, resources, and tags', async () => {
    const dao = new BuiltinPromptDaoDbImpl();
    mockPromptRepository.findByName.mockResolvedValue(null);
    mockResourceRepository.findByUris.mockResolvedValue([
      { id: 'resource-id-1', uri: 'resource://testing/env' },
    ]);
    mockPromptRepository.create.mockResolvedValue({
      id: 'skill-1',
      name: 'test-backend',
      title: 'Test Backend',
      template: 'Run tests',
      type: 'skill',
      resourceLinks: [{ resource: { uri: 'resource://testing/env' } }],
      tags: ['testing', 'backend'],
      enabled: false,
    });

    const created = await dao.create({
      name: 'test-backend',
      title: 'Test Backend',
      template: 'Run tests',
      type: 'skill',
      resources: ['resource://testing/env'],
      tags: ['testing', 'backend'],
      enabled: false,
    });

    expect(mockResourceRepository.findByUris).toHaveBeenCalledWith(['resource://testing/env']);
    expect(mockPromptRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'skill',
        resourceIds: ['resource-id-1'],
        tags: ['testing', 'backend'],
      }),
    );
    expect(created.type).toBe('skill');
    expect(created.resources).toEqual(['resource://testing/env']);
    expect(created.tags).toEqual(['testing', 'backend']);
  });

  it('should map type, resources, tags from entity to model', async () => {
    const dao = new BuiltinPromptDaoDbImpl();
    mockPromptRepository.findAll.mockResolvedValue([
      {
        id: 'skill-1',
        name: 'test-backend',
        title: 'Test Backend',
        template: 'Run tests',
        type: 'skill',
        resourceLinks: [{ resource: { uri: 'resource://testing/env' } }],
        tags: ['testing'],
        enabled: true,
      },
    ]);

    const results = await dao.findAll();

    expect(results[0].type).toBe('skill');
    expect(results[0].resources).toEqual(['resource://testing/env']);
    expect(results[0].tags).toEqual(['testing']);
  });

  it('should reject immutable name change on update', async () => {
    const dao = new BuiltinPromptDaoDbImpl();
    mockPromptRepository.findById.mockResolvedValue({
      id: 'skill-1',
      name: 'original',
      template: 'x',
    });

    await expect(dao.update('skill-1', { name: 'changed' })).rejects.toThrow(
      "Field 'name' is immutable",
    );
  });

  it('should update only provided fields', async () => {
    const dao = new BuiltinPromptDaoDbImpl();
    mockPromptRepository.findById.mockResolvedValue({
      id: 'skill-1',
      name: 'test',
      template: 'old',
      type: 'skill',
      tags: ['old-tag'],
      enabled: true,
    });
    mockPromptRepository.update.mockResolvedValue({
      id: 'skill-1',
      name: 'test',
      template: 'old',
      type: 'skill',
      tags: ['new-tag'],
      enabled: true,
    });

    await dao.update('skill-1', { tags: ['new-tag'] });

    expect(mockPromptRepository.update).toHaveBeenCalledWith(
      'skill-1',
      expect.objectContaining({ tags: ['new-tag'] }),
    );
    const updatePayload = mockPromptRepository.update.mock.calls[0][1];
    expect(updatePayload).not.toHaveProperty('template');
    expect(updatePayload).not.toHaveProperty('type');
  });

  it('should pass null values to repository for clearing fields', async () => {
    const dao = new BuiltinPromptDaoDbImpl();
    mockPromptRepository.findById.mockResolvedValue({
      id: 'skill-1', name: 'test', template: 'x', description: 'old', tags: ['old'], enabled: true,
    });
    mockPromptRepository.update.mockResolvedValue({
      id: 'skill-1', name: 'test', template: 'x', enabled: true,
    });

    await dao.update('skill-1', { description: null as any, tags: null as any });

    const updatePayload = mockPromptRepository.update.mock.calls[0][1];
    expect(updatePayload).toHaveProperty('description', null);
    expect(updatePayload).toHaveProperty('tags', null);
  });

  it('should use explicit enabled value from data, not default to true', async () => {
    const dao = new BuiltinPromptDaoDbImpl();
    mockPromptRepository.findByName.mockResolvedValue(null);
    mockPromptRepository.create.mockImplementation(async (data: any) => ({ id: 'uuid', ...data }));

    const created = await dao.create({
      name: 'my-skill', template: 'x', type: 'skill', enabled: false,
    });

    expect(mockPromptRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });
});

describe('BuiltinResourceDaoDbImpl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should create resource in database repository', async () => {
    const dao = new BuiltinResourceDaoDbImpl();
    mockResourceRepository.findByUri.mockResolvedValue(null);
    mockResourceRepository.create.mockResolvedValue({
      id: 'resource-1',
      uri: 'resource://docs/intro',
      name: 'Intro',
      description: 'Introduction',
      mimeType: 'text/plain',
      content: 'hello',
      enabled: true,
    });

    const created = await dao.create({
      uri: 'resource://docs/intro',
      name: 'Intro',
      description: 'Introduction',
      mimeType: 'text/plain',
      content: 'hello',
      enabled: true,
    });

    expect(mockResourceRepository.findByUri).toHaveBeenCalledWith('resource://docs/intro');
    expect(mockResourceRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        uri: 'resource://docs/intro',
        content: 'hello',
        enabled: true,
      }),
    );
    expect(created.id).toBe('resource-1');
  });

  it('should reject duplicate resource uri', async () => {
    const dao = new BuiltinResourceDaoDbImpl();
    mockResourceRepository.findByUri.mockResolvedValue({
      id: 'existing',
      uri: 'resource://docs/intro',
    });

    await expect(
      dao.create({
        uri: 'resource://docs/intro',
        content: 'hello',
      }),
    ).rejects.toThrow("Builtin resource with URI 'resource://docs/intro' already exists");
  });
});
