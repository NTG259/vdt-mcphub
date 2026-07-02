import { Request, Response } from 'express';
import { ApiResponse, BuiltinResource } from '../types/index.js';
import { getBuiltinPromptDao, getBuiltinResourceDao } from '../dao/index.js';
import { handleReadResourceRequest } from '../services/mcpService.js';
import { canAccessOwnedItem, canMutateOwnedItem } from '../utils/ownerResolution.js';
import { getDataService } from '../services/services.js';

const ALLOWED_UPDATE_FIELDS = ['name', 'description', 'mimeType', 'content', 'enabled', 'type', 'sensitive', 'visibility'] as const;

type RequestUser = { id?: string; username: string; isAdmin?: boolean };

function getRequestUser(req: Request): RequestUser | null {
  return ((req as any).user as RequestUser | undefined) || null;
}

function isAdmin(req: Request): boolean {
  return !!(req as any).user?.isAdmin;
}

type RedactedResource = Omit<BuiltinResource, 'content'> & { contentRedacted: true };

function redactContent(resource: BuiltinResource): RedactedResource {
  const { content: _content, ...rest } = resource;
  return { ...rest, contentRedacted: true };
}

async function findSkillsUsingUri(uri: string): Promise<string[]> {
  const prompts = await getBuiltinPromptDao().findAll();
  return prompts
    .filter((p) => Array.isArray(p.resources) && p.resources.includes(uri))
    .map((p) => p.name);
}

export const listBuiltinResources = async (req: Request, res: Response): Promise<void> => {
  try {
    const resources = await getBuiltinResourceDao().findAll();
    const visibleResources = getDataService().filterData(resources) as BuiltinResource[];
    const data = visibleResources.map((r) => (r.sensitive ? redactContent(r) : r));
    const response: ApiResponse = { success: true, data };
    res.json(response);
  } catch (error) {
    console.error('Error listing built-in resources:', error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to list built-in resources',
    });
  }
};

export const getBuiltinResource = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const resource = await getBuiltinResourceDao().findById(id);
    if (!resource) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in resource not found' });
      return;
    }
    if (!canAccessOwnedItem(resource, getRequestUser(req))) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in resource not found' });
      return;
    }
    const data = resource.sensitive && !isAdmin(req) ? redactContent(resource) : resource;
    const response: ApiResponse = { success: true, data };
    res.json(response);
  } catch (error) {
    console.error('Error getting built-in resource:', error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to get built-in resource',
    });
  }
};

export const createBuiltinResource = async (req: Request, res: Response): Promise<void> => {
  try {
    const currentUser = getRequestUser(req);
    if (!currentUser) {
      res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Authentication required' });
      return;
    }

    const body = { ...req.body };

    if (!body.uri || typeof body.uri !== 'string' || !body.uri.trim()) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'uri is required' });
      return;
    }
    if (!body.content || typeof body.content !== 'string') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'content is required' });
      return;
    }

    const resourceType = body.type ?? 'static';
    if (resourceType !== 'static' && resourceType !== 'safety') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "type must be 'static' or 'safety'" });
      return;
    }

    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'enabled must be a boolean' });
      return;
    }
    if (body.sensitive !== undefined && typeof body.sensitive !== 'boolean') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'sensitive must be a boolean' });
      return;
    }
    if (body.visibility !== undefined && body.visibility !== 'private' && body.visibility !== 'public') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "visibility must be 'private' or 'public'" });
      return;
    }

    // 'safety' resources and 'sensitive' content are a system-wide governance
    // concern — only admins may create them, regardless of who would own them.
    if (!currentUser.isAdmin && (resourceType === 'safety' || body.sensitive === true)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Admin access required to create safety or sensitive resources' });
      return;
    }

    const owner = currentUser.isAdmin ? (body.owner as string | undefined) : (currentUser.id ?? currentUser.username);
    const visibility = body.visibility === 'public' ? 'public' : 'private';

    const dto: Omit<BuiltinResource, 'id'> = {
      uri: body.uri.trim(),
      content: body.content,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'text/plain',
      enabled: body.enabled !== false,
      type: resourceType,
      sensitive: body.sensitive === true,
      owner,
      visibility,
    };
    if (typeof body.name === 'string') dto.name = body.name.trim() || undefined;
    if (typeof body.description === 'string') dto.description = body.description.trim() || undefined;

    const resource = await getBuiltinResourceDao().create(dto);
    const response: ApiResponse<BuiltinResource> = { success: true, data: resource };
    res.status(201).json(response);
  } catch (error) {
    console.error('Error creating built-in resource:', error);
    if (error instanceof Error && error.message.includes('already exists')) {
      res.status(409).json({ success: false, code: 'DUPLICATE_URI', message: error.message });
      return;
    }
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to create built-in resource',
    });
  }
};

export const updateBuiltinResource = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const body = { ...req.body };

    const existing = await getBuiltinResourceDao().findById(id);
    if (!existing) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in resource not found' });
      return;
    }

    const currentUser = getRequestUser(req);
    if (!canMutateOwnedItem(existing, currentUser)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'You do not have permission to modify this resource' });
      return;
    }

    if (body.uri !== undefined && body.uri !== existing.uri) {
      res.status(400).json({ success: false, code: 'FIELD_IMMUTABLE', message: "Field 'uri' is immutable and cannot be changed" });
      return;
    }

    if (body.type !== undefined && body.type !== 'static' && body.type !== 'safety') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "type must be 'static' or 'safety'" });
      return;
    }

    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'enabled must be a boolean' });
      return;
    }
    if (body.sensitive !== undefined && typeof body.sensitive !== 'boolean') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'sensitive must be a boolean' });
      return;
    }
    if (body.visibility !== undefined && body.visibility !== 'private' && body.visibility !== 'public') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "visibility must be 'private' or 'public'" });
      return;
    }

    const effectiveType = body.type ?? existing.type;
    const effectiveSensitive = body.sensitive ?? existing.sensitive;
    if (!currentUser?.isAdmin && (effectiveType === 'safety' || effectiveSensitive === true)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Admin access required for safety or sensitive resources' });
      return;
    }

    const dto: Partial<Omit<BuiltinResource, 'id'>> = {};
    for (const key of ALLOWED_UPDATE_FIELDS) {
      if (key in body) {
        (dto as any)[key] = body[key];
      }
    }

    const resource = await getBuiltinResourceDao().update(id, dto);
    if (!resource) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in resource not found' });
      return;
    }
    const response: ApiResponse<BuiltinResource> = { success: true, data: resource };
    res.json(response);
  } catch (error) {
    console.error('Error updating built-in resource:', error);
    if (error instanceof Error && error.message.includes('already exists')) {
      res.status(409).json({ success: false, code: 'DUPLICATE_URI', message: error.message });
      return;
    }
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to update built-in resource',
    });
  }
};

export const deleteBuiltinResource = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const existing = await getBuiltinResourceDao().findById(id);
    if (!existing) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in resource not found' });
      return;
    }
    if (!canMutateOwnedItem(existing, getRequestUser(req))) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'You do not have permission to delete this resource' });
      return;
    }

    const force = req.query.force === 'true';
    if (!force) {
      const usingSkills = await findSkillsUsingUri(existing.uri);
      if (usingSkills.length > 0) {
        res.status(409).json({
          success: false,
          code: 'RESOURCE_IN_USE',
          message: 'Resource is referenced by one or more skills',
          details: { skills: usingSkills },
        });
        return;
      }
    }

    await getBuiltinResourceDao().delete(id);
    res.json({ success: true, message: 'Built-in resource deleted' });
  } catch (error) {
    console.error('Error deleting built-in resource:', error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to delete built-in resource',
    });
  }
};

export const readResource = async (req: Request, res: Response): Promise<void> => {
  try {
    const { uri } = req.body;
    if (!uri) {
      res.status(400).json({ success: false, message: 'uri is required' });
      return;
    }

    const builtinResource = await getBuiltinResourceDao().findByUri(uri);
    if (builtinResource && !canAccessOwnedItem(builtinResource, getRequestUser(req))) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Resource not found' });
      return;
    }

    // Block non-admin from reading sensitive built-in resource content
    if (builtinResource?.sensitive && !isAdmin(req)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Admin access required to read sensitive resource content' });
      return;
    }

    const result = await handleReadResourceRequest({ params: { uri } }, {});
    const response: ApiResponse = { success: true, data: result };
    res.json(response);
  } catch (error) {
    console.error('Error reading resource:', error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to read resource',
    });
  }
};
