import { Request, Response } from 'express';
import { ApiResponse, TestModelOption, CreateTestSessionInput, ITestSession } from '../types/index.js';
import { MODEL_CATALOG } from '../config/modelCatalog.js';
import { TestSessionService } from '../services/testing/TestSessionService.js';

function isAdmin(req: Request): boolean {
  return !!(req as any).user?.isAdmin;
}

const sessionService = new TestSessionService();

export async function getTestModels(req: Request, res: Response): Promise<void> {
  const models: TestModelOption[] = isAdmin(req)
    ? MODEL_CATALOG
    : MODEL_CATALOG.filter((m) => m.enabled);

  const response: ApiResponse<TestModelOption[]> = { success: true, data: models };
  res.json(response);
}

export async function createTestSession(req: Request, res: Response): Promise<void> {
  const { modelId, skillName, groupId } = req.body as CreateTestSessionInput;

  if (!modelId || !skillName || !groupId) {
    res.status(400).json({ success: false, error: 'modelId, skillName, and groupId are required' });
    return;
  }

  try {
    const session = await sessionService.create({ modelId, skillName, groupId });
    // Fire-and-forget: run in background so the response returns immediately
    sessionService.run(session.id).catch(() => {});
    const response: ApiResponse<ITestSession> = { success: true, data: session };
    res.status(201).json(response);
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function getTestSession(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  try {
    const session = await sessionService.getById(id);
    if (!session) {
      res.status(404).json({ success: false, error: 'Test session not found' });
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
    const sessions = await sessionService.getAll();
    const response: ApiResponse<ITestSession[]> = { success: true, data: sessions };
    res.json(response);
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}

export async function cancelTestSession(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  try {
    const session = await sessionService.cancel(id);
    if (!session) {
      res.status(404).json({ success: false, error: 'Test session not found' });
      return;
    }
    const response: ApiResponse<ITestSession> = { success: true, data: session };
    res.json(response);
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
}
