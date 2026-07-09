import { BuiltinPrompt, ITestSession } from '../../../src/types/index.js';

const mockPromptDao = { findById: jest.fn(), findByName: jest.fn() };
const mockResourceDao = { findByUri: jest.fn() };
const mockSessionDao = { findById: jest.fn(), update: jest.fn() };

jest.mock('../../../src/dao/index.js', () => ({
  getBuiltinPromptDao: () => mockPromptDao,
  getBuiltinResourceDao: () => mockResourceDao,
  getTestSessionDao: () => mockSessionDao,
}));

const mockProviderRun = jest.fn();
jest.mock('../../../src/services/testing/agents/registry.js', () => ({
  getAgentProvider: () => ({ id: 'claude', run: mockProviderRun }),
}));

jest.mock('../../../src/services/sandbox/SandboxLeasePool.js', () => ({
  SandboxLeasePool: { getInstance: () => ({ acquire: jest.fn(), release: jest.fn() }) },
}));

jest.mock('../../../src/services/sandbox/sandboxSshTunnel.js', () => ({
  getSandboxSshTarget: () => null,
}));

const mockScore = jest.fn();
jest.mock('../../../src/services/testing/selfScoring.js', () => ({
  scoreAgainstExpectedOutput: (...args: unknown[]) => mockScore(...args),
}));

import { TestSessionService } from '../../../src/services/testing/TestSessionService.js';

function baseSkill(overrides: Partial<BuiltinPrompt> = {}): BuiltinPrompt {
  return {
    id: 'skill-1',
    name: 'my-skill',
    title: 'My Skill',
    template: 'Do the thing',
    type: 'skill',
    enabled: true,
    ...overrides,
  };
}

function baseSession(overrides: Partial<ITestSession> = {}): ITestSession {
  return {
    id: 'session-1',
    modelId: 'claude',
    skillName: 'my-skill',
    builtinPromptId: 'skill-1',
    groupId: 'group-1',
    status: 'queued',
    createdAt: 'now',
    updatedAt: 'now',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSessionDao.update.mockImplementation(async (_id: string, data: Partial<ITestSession>) => ({
    ...baseSession(),
    ...data,
  }));
});

const criteria = [{ name: 'Mentions X', expectedValue: 'Output should mention X', required: true }];

describe('TestSessionService.run — self-scoring', () => {
  it('does not grade when the skill has no expectedOutput', async () => {
    mockSessionDao.findById.mockResolvedValue(baseSession());
    mockPromptDao.findById.mockResolvedValue(baseSkill());
    mockProviderRun.mockResolvedValue({ text: 'done', toolCalls: [] });

    const service = new TestSessionService();
    await service.run('session-1');

    expect(mockScore).not.toHaveBeenCalled();
    const updates = mockSessionDao.update.mock.calls.map((c) => c[1]);
    expect(updates.some((u) => 'selfScoreResults' in u)).toBe(false);
  });

  it('persists the self-score when the skill declares expectedOutput', async () => {
    mockSessionDao.findById.mockResolvedValue(baseSession());
    mockPromptDao.findById.mockResolvedValue(baseSkill({ expectedOutput: criteria }));
    mockProviderRun.mockResolvedValue({ text: 'done, mentions X', toolCalls: [] });
    mockScore.mockResolvedValue([
      { name: 'Mentions X', required: true, passed: true, reasoning: 'It mentions X.' },
    ]);

    const service = new TestSessionService();
    await service.run('session-1');

    expect(mockScore).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedOutput: criteria,
        finalText: 'done, mentions X',
      }),
    );
    const updates = mockSessionDao.update.mock.calls.map((c) => c[1]);
    expect(updates).toContainEqual(
      expect.objectContaining({
        selfScoreResults: [{ name: 'Mentions X', required: true, passed: true, reasoning: 'It mentions X.' }],
      }),
    );
  });

  it('does not change session status when grading fails', async () => {
    mockSessionDao.findById.mockResolvedValue(baseSession());
    mockPromptDao.findById.mockResolvedValue(baseSkill({ expectedOutput: criteria }));
    mockProviderRun.mockResolvedValue({ text: 'done', toolCalls: [] });
    mockScore.mockRejectedValue(new Error('grader exploded'));

    const service = new TestSessionService();
    const result = await service.run('session-1');

    const updates = mockSessionDao.update.mock.calls.map((c) => c[1]);
    expect(updates.some((u) => u.status === 'passed')).toBe(true);
    expect(updates.some((u) => 'selfScoreResults' in u)).toBe(false);
    expect(result).toBeDefined();
  });
});
