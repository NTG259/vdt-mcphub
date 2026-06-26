import { Request, Response } from 'express';
import { ApiResponse, BuiltinResource } from '../types/index.js';
import { getBuiltinPromptDao, getBuiltinResourceDao } from '../dao/index.js';
import { handleReadResourceRequest } from '../services/mcpService.js';

const ALLOWED_CREATE_FIELDS = ['uri', 'name', 'description', 'mimeType', 'content', 'enabled', 'type', 'sensitive'] as const;
const ALLOWED_UPDATE_FIELDS = ['name', 'description', 'mimeType', 'content', 'enabled', 'type', 'sensitive'] as const;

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

async function findEnabledSkillsUsingUri(uri: string): Promise<string[]> {
  const prompts = await getBuiltinPromptDao().findAll();
  return prompts
    .filter((p) => p.enabled !== false && Array.isArray(p.resources) && p.resources.includes(uri))
    .map((p) => p.name);
}

export const listBuiltinResources = async (req: Request, res: Response): Promise<void> => {
  try {
    const resources = await getBuiltinResourceDao().findAll();
    const data = resources.map((r) => (r.sensitive ? redactContent(r) : r));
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
    if (!isAdmin(req)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Admin access required' });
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

    const dto: Omit<BuiltinResource, 'id'> = {
      uri: body.uri.trim(),
      content: body.content,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'text/plain',
      enabled: body.enabled !== false,
      type: resourceType,
      sensitive: body.sensitive === true,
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
    if (!isAdmin(req)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Admin access required' });
      return;
    }

    const { id } = req.params;
    const body = { ...req.body };

    const existing = await getBuiltinResourceDao().findById(id);
    if (!existing) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in resource not found' });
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

    // Block disabling a resource that enabled skills still reference
    if (body.enabled === false && existing.enabled !== false) {
      const usingSkills = await findEnabledSkillsUsingUri(existing.uri);
      if (usingSkills.length > 0) {
        res.status(409).json({
          success: false,
          code: 'RESOURCE_IN_USE',
          message: 'Cannot disable resource that is referenced by enabled skills',
          details: { skills: usingSkills },
        });
        return;
      }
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
    if (!isAdmin(req)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Admin access required' });
      return;
    }

    const { id } = req.params;

    const existing = await getBuiltinResourceDao().findById(id);
    if (!existing) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in resource not found' });
      return;
    }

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

    // Block non-admin from reading sensitive built-in resource content
    const builtinResource = await getBuiltinResourceDao().findByUri(uri);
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
