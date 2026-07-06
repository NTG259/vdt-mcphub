import { Request, Response } from 'express';
import { ApiResponse, IGroup, TestModelOption, CreateTestSessionInput, ITestSession } from '../types/index.js';
import { MODEL_CATALOG, validateModelId } from '../config/modelCatalog.js';
import { TestSessionService } from '../services/testing/TestSessionService.js';
import { SandboxLeasePool } from '../services/sandbox/SandboxLeasePool.js';
import { getBuiltinPromptDao, getGroupDao } from '../dao/index.js';
import { canAccessOwnedItem } from '../utils/ownerResolution.js';

type RequestUser = {
  id?: string;
  username: string;
  isAdmin?: boolean;
};

function isAdmin(req: Request): boolean {
  return !!(req as any).user?.isAdmin;
}

function getRequestUser(req: Request): RequestUser | null {
  return ((req as any).user as RequestUser | undefined) || null;
}

function canAccessGroup(user: RequestUser | null, group: IGroup): boolean {
  if (!user) return false;
  if (user.isAdmin) return true;
  return !!group.owner && group.owner === user.id;
}

let _sessionService: TestSessionService | null = null;
function getSessionService(): TestSessionService {
  if (!_sessionService) _sessionService = new TestSessionService();
  return _sessionService;
}

export async function provisionSandbox(req: Request, res: Response): Promise<void> {
  const { containerName } = req.body as { containerName?: string };
  if (!containerName || typeof containerName !== 'string' || !containerName.trim()) {
    res.status(400).json({ success: false, error: 'containerName is required' });
    return;
  }
  try {
    const lease = await SandboxLeasePool.getInstance().provisionContainer(containerName.trim());
    res.status(201).json({ success: true, data: lease });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function getSandboxPoolStatus(req: Request, res: Response): Promise<void> {
  try {
    const status = await SandboxLeasePool.getInstance().getPoolStatus();
    res.json({ success: true, data: status });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function listSandboxLeases(req: Request, res: Response): Promise<void> {
  try {
    const leases = await SandboxLeasePool.getInstance().listLeases();
    res.json({ success: true, data: leases });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function repairSandboxLease(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  try {
    const lease = await SandboxLeasePool.getInstance().repair(id);
    if (!lease) {
      res.status(404).json({ success: false, error: `Sandbox lease '${id}' not found` });
      return;
    }
    res.json({ success: true, data: lease });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function markSandboxLeaseAvailable(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  try {
    const lease = await SandboxLeasePool.getInstance().markAvailable(id);
    if (!lease) {
      res.status(404).json({ success: false, error: `Sandbox lease '${id}' not found` });
      return;
    }
    res.json({ success: true, data: lease });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function getTestModels(req: Request, res: Response): Promise<void> {
  const models: TestModelOption[] = isAdmin(req)
    ? MODEL_CATALOG
    : MODEL_CATALOG.filter((m) => m.enabled);

  const response: ApiResponse<TestModelOption[]> = { success: true, data: models };
  res.json(response);
}

export async function createTestSession(req: Request, res: Response): Promise<void> {
  const { modelId, skillName, groupId, arguments: args, notes, sandboxEnabled } =
    req.body as CreateTestSessionInput;

  if (!modelId || !skillName || !groupId) {
    res.status(400).json({ success: false, error: 'modelId, skillName, and groupId are required' });
    return;
  }

  // Validate modelId
  if (!validateModelId(modelId)) {
    res.status(400).json({ success: false, error: `Model '${modelId}' not found or disabled` });
    return;
  }

  // Validate skillName — must exist, be type 'skill', and be enabled
  const promptDao = getBuiltinPromptDao();
  const skill = await promptDao.findByName(skillName);
  if (!skill) {
    res.status(400).json({ success: false, error: `Skill '${skillName}' not found` });
    return;
  }
  if (skill.type !== 'skill') {
    res.status(400).json({ success: false, error: `'${skillName}' is not a skill (type: ${skill.type})` });
    return;
  }
  if (skill.enabled === false) {
    res.status(400).json({ success: false, error: `Skill '${skillName}' is disabled` });
    return;
  }
  if (!canAccessOwnedItem(skill, getRequestUser(req))) {
    res.status(403).json({ success: false, error: `You do not have permission to test skill '${skillName}'` });
    return;
  }

  // Validate groupId
  const groupDao = getGroupDao();
  const group = await groupDao.findById(groupId);
  if (!group) {
    res.status(404).json({ success: false, error: `Group '${groupId}' not found` });
    return;
  }

  if (!canAccessGroup(getRequestUser(req), group)) {
    res.status(403).json({ success: false, error: 'Forbidden' });
    return;
  }

  try {
    const session = await getSessionService().create(
      { modelId, skillName, groupId, arguments: args, notes, sandboxEnabled },
      skill.id,
    );
    getSessionService().run(session.id).catch(() => {});
    const response: ApiResponse<ITestSession> = { success: true, data: session };
    res.status(201).json(response);
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function getTestSession(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  try {
    const session = await getSessionService().getById(id);
    if (!session) {
      res.status(404).json({ success: false, error: 'Test session not found' });
      return;
    }

    const group = await getGroupDao().findById(session.groupId);
    if (!group || !canAccessGroup(getRequestUser(req), group)) {
      res.status(403).json({ success: false, error: 'Forbidden' });
      return;
    }

    const response: ApiResponse<ITestSession> = { success: true, data: session };
    res.json(response);
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function listTestSessions(req: Request, res: Response): Promise<void> {
  try {
    const sessions = await getSessionService().getAll();

    const user = getRequestUser(req);
    if (user?.isAdmin) {
      const response: ApiResponse<ITestSession[]> = { success: true, data: sessions };
      res.json(response);
      return;
    }

    const ownedGroups = user?.id ? await getGroupDao().findByOwner(user.id) : [];
    const ownedGroupIds = new Set(ownedGroups.map((g) => g.id));
    const visibleSessions = sessions.filter((s) => ownedGroupIds.has(s.groupId));

    const response: ApiResponse<ITestSession[]> = { success: true, data: visibleSessions };
    res.json(response);
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function cancelTestSession(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  try {
    const existing = await getSessionService().getById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Test session not found' });
      return;
    }

    const group = await getGroupDao().findById(existing.groupId);
    if (!group || !canAccessGroup(getRequestUser(req), group)) {
      res.status(403).json({ success: false, error: 'Forbidden' });
      return;
    }

    const session = await getSessionService().cancel(id);
    const response: ApiResponse<ITestSession> = { success: true, data: session! };
    res.json(response);
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}
