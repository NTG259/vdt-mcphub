import { Request, Response } from 'express';
import { ApiResponse, BuiltinPrompt, ExpectedOutputCriterion, PromptArgument } from '../types/index.js';
import { getBuiltinPromptDao, getBuiltinResourceDao } from '../dao/index.js';
import { canAccessOwnedItem, canMutateOwnedItem } from '../utils/ownerResolution.js';
import { getDataService } from '../services/services.js';

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/;
const ALLOWED_FIELDS = ['title', 'description', 'template', 'arguments', 'expectedOutput', 'enabled', 'type', 'resources', 'tags', 'visibility'] as const;

type RequestUser = { id?: string; username: string; isAdmin?: boolean };

function getRequestUser(req: Request): RequestUser | null {
  return ((req as any).user as RequestUser | undefined) || null;
}

function normalizeTags(tags: unknown): string[] | null {
  if (tags === null) return null;
  if (!Array.isArray(tags)) return null;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const t of tags) {
    if (typeof t !== 'string') continue;
    const normalized = t.trim().toLowerCase();
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

function validateArguments(args: unknown): { valid: boolean; message?: string; cleaned?: PromptArgument[] } {
  if (args === null) return { valid: true, cleaned: undefined };
  if (!Array.isArray(args)) return { valid: false, message: 'arguments must be an array' };
  const names = new Set<string>();
  const cleaned: PromptArgument[] = [];
  for (const arg of args) {
    if (typeof arg !== 'object' || arg === null) {
      return { valid: false, message: 'each argument must be an object' };
    }
    const a = arg as Record<string, unknown>;
    if (typeof a.name !== 'string' || !a.name.trim()) {
      return { valid: false, message: 'each argument must have a non-empty name' };
    }
    const trimmedName = a.name.trim();
    if (names.has(trimmedName)) {
      return { valid: false, message: `duplicate argument name '${trimmedName}'` };
    }
    if (a.title !== undefined && typeof a.title !== 'string') {
      return { valid: false, message: 'argument title must be a string' };
    }
    if (a.description !== undefined && typeof a.description !== 'string') {
      return { valid: false, message: 'argument description must be a string' };
    }
    if (a.required !== undefined && typeof a.required !== 'boolean') {
      return { valid: false, message: 'argument required must be a boolean' };
    }
    names.add(trimmedName);
    cleaned.push({
      name: trimmedName,
      title: typeof a.title === 'string' ? a.title : undefined,
      description: typeof a.description === 'string' ? a.description : undefined,
      required: typeof a.required === 'boolean' ? a.required : undefined,
    });
  }
  return { valid: true, cleaned };
}

function validateExpectedOutput(
  value: unknown,
): { valid: boolean; message?: string; cleaned?: ExpectedOutputCriterion[] } {
  if (value === null) return { valid: true, cleaned: undefined };
  if (!Array.isArray(value)) {
    return { valid: false, message: 'expectedOutput must be an array of criteria' };
  }
  const names = new Set<string>();
  const cleaned: ExpectedOutputCriterion[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) {
      return { valid: false, message: 'each expectedOutput criterion must be an object' };
    }
    const c = item as Record<string, unknown>;
    if (typeof c.name !== 'string' || !c.name.trim()) {
      return { valid: false, message: 'each expectedOutput criterion must have a non-empty name' };
    }
    const trimmedName = c.name.trim();
    if (names.has(trimmedName)) {
      return { valid: false, message: `duplicate expectedOutput criterion name '${trimmedName}'` };
    }
    if (c.description !== undefined && c.description !== null && typeof c.description !== 'string') {
      return { valid: false, message: 'expectedOutput criterion description must be a string or null' };
    }
    if (typeof c.expectedValue !== 'string' || !c.expectedValue.trim()) {
      return {
        valid: false,
        message: `expectedOutput criterion '${trimmedName}' must have a non-empty expectedValue`,
      };
    }
    if (typeof c.required !== 'boolean') {
      return {
        valid: false,
        message: `expectedOutput criterion '${trimmedName}' must have a boolean required flag`,
      };
    }
    names.add(trimmedName);
    cleaned.push({
      name: trimmedName,
      description: typeof c.description === 'string' ? c.description.trim() || undefined : undefined,
      expectedValue: c.expectedValue.trim(),
      required: c.required,
    });
  }
  return { valid: true, cleaned };
}

function dedupeUris(uris: string[]): string[] {
  return [...new Set(uris)];
}

async function validateResourceUris(uris: string[]): Promise<string[]> {
  const missing: string[] = [];
  const resourceDao = getBuiltinResourceDao();
  for (const uri of uris) {
    const resource = await resourceDao.findByUri(uri);
    if (!resource) missing.push(uri);
  }
  return missing;
}

function buildCreateDto(body: Record<string, unknown>): Omit<BuiltinPrompt, 'id'> {
  const promptType = (body.type as string) || 'template';
  const dto: Omit<BuiltinPrompt, 'id'> = {
    name: body.name as string,
    template: body.template as string,
    type: promptType as BuiltinPrompt['type'],
    enabled: promptType === 'skill' ? false : (body.enabled !== false),
  };
  if (body.title !== undefined && body.title !== null) dto.title = body.title as string;
  if (body.description !== undefined && body.description !== null) dto.description = body.description as string;
  if (body.expectedOutput !== undefined && body.expectedOutput !== null) dto.expectedOutput = body.expectedOutput as ExpectedOutputCriterion[];
  if (body.arguments !== undefined) dto.arguments = body.arguments as PromptArgument[];
  if (body.resources !== undefined) dto.resources = body.resources as string[];
  if (body.tags !== undefined) dto.tags = body.tags as string[];
  if (body.enabled !== undefined) dto.enabled = body.enabled as boolean;
  if (body.owner !== undefined) dto.owner = body.owner as string;
  if (body.visibility !== undefined) dto.visibility = body.visibility as BuiltinPrompt['visibility'];
  return dto;
}

function buildUpdateDto(body: Record<string, unknown>): Partial<Omit<BuiltinPrompt, 'id'>> {
  const dto: Partial<Omit<BuiltinPrompt, 'id'>> = {};
  for (const key of ALLOWED_FIELDS) {
    if (key in body) {
      (dto as any)[key] = body[key];
    }
  }
  return dto;
}

export const listBuiltinPrompts = async (_req: Request, res: Response): Promise<void> => {
  try {
    const prompts = await getBuiltinPromptDao().findAll();
    const visiblePrompts = getDataService().filterData(prompts);
    const response: ApiResponse<BuiltinPrompt[]> = {
      success: true,
      data: visiblePrompts,
    };
    res.json(response);
  } catch (error) {
    console.error('Error listing built-in prompts:', error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to list built-in prompts',
    });
  }
};

export const getBuiltinPrompt = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const prompt = await getBuiltinPromptDao().findById(id);
    if (!prompt) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in prompt not found' });
      return;
    }
    if (!canAccessOwnedItem(prompt, getRequestUser(req))) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in prompt not found' });
      return;
    }
    const response: ApiResponse<BuiltinPrompt> = { success: true, data: prompt };
    res.json(response);
  } catch (error) {
    console.error('Error getting built-in prompt:', error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to get built-in prompt',
    });
  }
};

export const createBuiltinPrompt = async (req: Request, res: Response): Promise<void> => {
  try {
    const currentUser = getRequestUser(req);
    if (!currentUser) {
      res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Authentication required' });
      return;
    }

    const body = { ...req.body };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const template = typeof body.template === 'string' ? body.template.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';

    if (!name) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'name is required' });
      return;
    }
    if (!SLUG_PATTERN.test(name)) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'name must be a lowercase slug (a-z, 0-9, hyphens, cannot start or end with hyphen)' });
      return;
    }
    if (!template) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'template is required and cannot be blank' });
      return;
    }

    const promptType = body.type || 'template';
    if (promptType !== 'skill' && promptType !== 'template') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "type must be 'skill' or 'template'" });
      return;
    }

    if (promptType === 'skill' && !title) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "title is required when type is 'skill'" });
      return;
    }

    if (body.description !== undefined && body.description !== null && typeof body.description !== 'string') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'description must be a string or null' });
      return;
    }

    if (body.expectedOutput !== undefined && body.expectedOutput !== null) {
      const eoResult = validateExpectedOutput(body.expectedOutput);
      if (!eoResult.valid) {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: eoResult.message });
        return;
      }
      body.expectedOutput = eoResult.cleaned;
    }

    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'enabled must be a boolean' });
      return;
    }

    if (body.arguments !== undefined && body.arguments !== null) {
      const argResult = validateArguments(body.arguments);
      if (!argResult.valid) {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: argResult.message });
        return;
      }
      body.arguments = argResult.cleaned;
    }

    if (body.resources !== undefined && body.resources !== null) {
      if (!Array.isArray(body.resources) || body.resources.some((r: unknown) => typeof r !== 'string')) {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'resources must be an array of URI strings' });
        return;
      }
      body.resources = body.resources.map((r: string) => r.trim());
      if (body.resources.some((r: string) => !r)) {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'resource URIs must be non-empty strings' });
        return;
      }
      body.resources = dedupeUris(body.resources);
      if (body.resources.length > 0) {
        const missing = await validateResourceUris(body.resources);
        if (missing.length > 0) {
          res.status(400).json({
            success: false,
            code: 'VALIDATION_ERROR',
            message: 'Referenced resource URIs do not exist',
            details: { missingUris: missing },
          });
          return;
        }
      }
    }

    if (body.tags !== undefined && body.tags !== null) {
      if (!Array.isArray(body.tags)) {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'tags must be an array of strings' });
        return;
      }
      if (body.tags.some((t: unknown) => typeof t !== 'string')) {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'tags must be an array of strings' });
        return;
      }
      body.tags = normalizeTags(body.tags);
    }

    if (body.visibility !== undefined && body.visibility !== 'private' && body.visibility !== 'public') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "visibility must be 'private' or 'public'" });
      return;
    }

    // Non-admins always own what they create; admins may leave content ownerless
    // (system-managed, matching pre-existing admin-authored skills/templates).
    const owner = currentUser.isAdmin ? (body.owner as string | undefined) : (currentUser.id ?? currentUser.username);
    const visibility = body.visibility === 'public' ? 'public' : 'private';

    const dto = buildCreateDto({
      ...body,
      name,
      template,
      title: title || undefined,
      type: promptType,
      owner,
      visibility,
    });

    const prompt = await getBuiltinPromptDao().create(dto);
    const response: ApiResponse<BuiltinPrompt> = { success: true, data: prompt };
    res.status(201).json(response);
  } catch (error) {
    console.error('Error creating built-in prompt:', error);
    if (error instanceof Error && error.message.includes('already exists')) {
      res.status(409).json({ success: false, code: 'DUPLICATE_NAME', message: error.message });
      return;
    }
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to create built-in prompt',
    });
  }
};

export const updateBuiltinPrompt = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const body = { ...req.body };

    const existing = await getBuiltinPromptDao().findById(id);
    if (!existing) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in prompt not found' });
      return;
    }

    const currentUser = getRequestUser(req);
    if (!canMutateOwnedItem(existing, currentUser)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'You do not have permission to modify this prompt' });
      return;
    }

    if (body.visibility !== undefined && body.visibility !== 'private' && body.visibility !== 'public') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "visibility must be 'private' or 'public'" });
      return;
    }

    if (body.name !== undefined && body.name !== existing.name) {
      res.status(400).json({ success: false, code: 'FIELD_IMMUTABLE', message: "Field 'name' is immutable and cannot be changed" });
      return;
    }

    if (body.type !== undefined && body.type !== 'skill' && body.type !== 'template') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "type must be 'skill' or 'template'" });
      return;
    }

    if ('title' in body && body.title !== null && body.title !== undefined) {
      const trimmedTitle = typeof body.title === 'string' ? body.title.trim() : '';
      if (!trimmedTitle) {
        const effectiveType = body.type ?? existing.type;
        if (effectiveType === 'skill') {
          res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "title is required when type is 'skill'" });
          return;
        }
      }
      body.title = trimmedTitle || undefined;
    }

    if ('template' in body) {
      const trimmedTemplate = typeof body.template === 'string' ? body.template.trim() : '';
      if (!trimmedTemplate) {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'template cannot be blank' });
        return;
      }
      body.template = trimmedTemplate;
    }

    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'enabled must be a boolean' });
      return;
    }

    const effectiveType = body.type ?? existing.type;
    if (effectiveType === 'skill') {
      const effectiveTitle = ('title' in body) ? body.title : existing.title;
      if (!effectiveTitle) {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: "title is required when type is 'skill'" });
        return;
      }
    }

    if ('arguments' in body) {
      if (body.arguments === null) {
        body.arguments = null;
      } else {
        const argResult = validateArguments(body.arguments);
        if (!argResult.valid) {
          res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: argResult.message });
          return;
        }
        body.arguments = argResult.cleaned ?? null;
      }
    }

    if ('resources' in body) {
      if (body.resources === null) {
        body.resources = null;
      } else {
        if (!Array.isArray(body.resources) || body.resources.some((r: unknown) => typeof r !== 'string')) {
          res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'resources must be an array of URI strings' });
          return;
        }
        body.resources = body.resources.map((r: string) => r.trim());
        if (body.resources.some((r: string) => !r)) {
          res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'resource URIs must be non-empty strings' });
          return;
        }
        body.resources = dedupeUris(body.resources);
        if (body.resources.length > 0) {
          const missing = await validateResourceUris(body.resources);
          if (missing.length > 0) {
            res.status(400).json({
              success: false,
              code: 'VALIDATION_ERROR',
              message: 'Referenced resource URIs do not exist',
              details: { missingUris: missing },
            });
            return;
          }
        }
      }
    }

    if ('tags' in body) {
      if (body.tags === null) {
        body.tags = null;
      } else {
        if (!Array.isArray(body.tags)) {
          res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'tags must be an array of strings' });
          return;
        }
        if (body.tags.some((t: unknown) => typeof t !== 'string')) {
          res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'tags must be an array of strings' });
          return;
        }
        body.tags = normalizeTags(body.tags);
      }
    }

    if ('description' in body) {
      if (body.description !== null && body.description !== undefined && typeof body.description !== 'string') {
        res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'description must be a string or null' });
        return;
      }
      if (typeof body.description === 'string') {
        body.description = body.description.trim();
      }
    }

    if ('expectedOutput' in body) {
      if (body.expectedOutput === null) {
        body.expectedOutput = null;
      } else {
        const eoResult = validateExpectedOutput(body.expectedOutput);
        if (!eoResult.valid) {
          res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: eoResult.message });
          return;
        }
        body.expectedOutput = eoResult.cleaned ?? null;
      }
    }

    const dto = buildUpdateDto(body);

    const prompt = await getBuiltinPromptDao().update(id, dto);
    if (!prompt) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in prompt not found' });
      return;
    }
    const response: ApiResponse<BuiltinPrompt> = { success: true, data: prompt };
    res.json(response);
  } catch (error) {
    console.error('Error updating built-in prompt:', error);
    if (error instanceof Error && error.message.includes('immutable')) {
      res.status(400).json({ success: false, code: 'FIELD_IMMUTABLE', message: error.message });
      return;
    }
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to update built-in prompt',
    });
  }
};

export const deleteBuiltinPrompt = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const existing = await getBuiltinPromptDao().findById(id);
    if (!existing) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in prompt not found' });
      return;
    }
    if (!canMutateOwnedItem(existing, getRequestUser(req))) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'You do not have permission to delete this prompt' });
      return;
    }

    const deleted = await getBuiltinPromptDao().delete(id);
    if (!deleted) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Built-in prompt not found' });
      return;
    }
    res.json({ success: true, message: 'Built-in prompt deleted' });
  } catch (error) {
    console.error('Error deleting built-in prompt:', error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to delete built-in prompt',
    });
  }
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Dedicated, unauthenticated read endpoint for a single skill — lets an external
// agent fetch a skill's rendered instructions directly by name, without acting as
// a full MCP client (connect + prompts/list + prompts/get). Mirrors the visibility
// rule already enforced for prompts/get in mcpService.ts: only enabled, public
// skills are served; anything else responds identically to "not found" so the
// endpoint never reveals whether a private/disabled skill exists.
export const getSkillContent = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name } = req.params;
    const prompt = await getBuiltinPromptDao().findByName(name);

    if (
      !prompt ||
      prompt.type !== 'skill' ||
      prompt.enabled === false ||
      (prompt.visibility ?? 'public') !== 'public'
    ) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Skill not found' });
      return;
    }

    let template = prompt.template;
    for (const [key, value] of Object.entries(req.query)) {
      if (typeof value !== 'string') continue;
      template = template.replace(new RegExp(`\\{\\{${escapeRegExp(key)}\\}\\}`, 'g'), value);
    }

    // Return the skill's own record as-is (same shape as the admin UI's JSON
    // mode / the create-skill payload) — only the template is substituted when
    // query-string arguments are supplied, everything else is untouched.
    res.json({ ...prompt, template });
  } catch (error) {
    console.error('Error serving skill content:', error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to load skill',
    });
  }
};
