import express from 'express';
import { check } from 'express-validator';
import config from '../config/index.js';
import {
  getAllServers,
  getAllSettings,
  getServerConfig,
  createServer,
  batchCreateServers,
  updateServer,
  deleteServer,
  toggleServer,
  reloadServer,
  reinstallServerHandler,
  clearCache,
  toggleTool,
  updateToolDescription,
  resetToolDescription,
  togglePrompt,
  updatePromptDescription,
  resetPromptDescription,
  toggleResource,
  updateResourceDescription,
  resetResourceDescription,
  updateSystemConfig,
} from '../controllers/serverController.js';
import { getServerCostsHandler, getGroupCostsHandler } from '../controllers/contextCostController.js';
import {
  getGroups,
  getGroup,
  createNewGroup,
  batchCreateGroups,
  updateExistingGroup,
  deleteExistingGroup,
  addServerToExistingGroup,
  removeServerFromExistingGroup,
  getGroupServers,
  updateGroupServersBatch,
  getGroupServerConfigs,
  getGroupServerConfig,
  updateGroupServerTools,
} from '../controllers/groupController.js';
import {
  getUsers,
  getUser,
  createUser,
  updateExistingUser,
  deleteExistingUser,
  getUserStats,
} from '../controllers/userController.js';
import { login, register, getCurrentUser, changePassword } from '../controllers/authController.js';
import { getAllLogs, clearLogs, streamLogs } from '../controllers/logController.js';
import {
  getRuntimeConfig,
  getPublicConfig,
  getMcpSettingsJson,
} from '../controllers/configController.js';
import { callTool } from '../controllers/toolController.js';
import { getPrompt } from '../controllers/promptController.js';
import {
  listBuiltinPrompts,
  getBuiltinPrompt,
  createBuiltinPrompt,
  updateBuiltinPrompt,
  deleteBuiltinPrompt,
  getSkillContent,
} from '../controllers/builtinPromptController.js';
import {
  getTestModels,
  createTestSession,
  getTestSession,
  listTestSessions,
  cancelTestSession,
  getSandboxPoolStatus,
  provisionSandbox,
  listSandboxLeases,
  repairSandboxLease,
  markSandboxLeaseAvailable,
} from '../controllers/testingController.js';
import {
  listBuiltinResources,
  getBuiltinResource,
  createBuiltinResource,
  updateBuiltinResource,
  deleteBuiltinResource,
  readResource,
} from '../controllers/builtinResourceController.js';
import { uploadMcpbFile, uploadMiddleware } from '../controllers/mcpbController.js';
import { healthCheck } from '../controllers/healthController.js';
import {
  getOpenAPISpec,
  getOpenAPIServers,
  getOpenAPIStats,
  executeToolViaOpenAPI,
  getGroupOpenAPISpec,
} from '../controllers/openApiController.js';
import swaggerUi from 'swagger-ui-express';
import { generateOpenAPISpec } from '../services/openApiGeneratorService.js';
import { adminApiSpec } from '../openapi/adminApiSpec.js';
import {
  getBearerKeys,
  createBearerKey,
  updateBearerKey,
  deleteBearerKey,
} from '../controllers/bearerKeyController.js';
import {
  checkActivityAvailable,
  getActivities,
  getActivityById,
  getActivityStats,
  getActivityFilterOptions,
  deleteOldActivities,
} from '../controllers/activityController.js';
import {
  exportConfigTemplate,
  exportGroupAsTemplate,
  importConfigTemplate,
} from '../controllers/templateController.js';
import { auth, requireAdmin } from '../middlewares/auth.js';
import { authenticatedRouteRateLimiter, templateRateLimiter } from '../utils/rateLimit.js';

const router = express.Router();
const authenticatedRouter = express.Router();

export const initRoutes = async (app: express.Application): Promise<void> => {
  // Health check endpoint (no auth required, accessible at /health)
  app.get('/health', healthCheck);

  authenticatedRouter.use(authenticatedRouteRateLimiter);
  router.use(authenticatedRouter);

  // API routes protected by auth middleware in middlewares/index.ts and rate limited here
  authenticatedRouter.get('/servers', getAllServers);
  authenticatedRouter.get('/servers/:name', getServerConfig);
  authenticatedRouter.get('/settings', getAllSettings);
  authenticatedRouter.post('/servers', createServer);
  authenticatedRouter.post('/servers/batch', batchCreateServers);
  authenticatedRouter.put('/servers/:name', updateServer);
  authenticatedRouter.delete('/servers/:name', deleteServer);
  authenticatedRouter.post('/servers/:name/toggle', toggleServer);
  authenticatedRouter.post('/servers/:name/reload', reloadServer);
  authenticatedRouter.post('/servers/:name/reinstall', reinstallServerHandler);
  authenticatedRouter.post('/servers/:serverName/tools/:toolName/toggle', toggleTool);
  authenticatedRouter.put(
    '/servers/:serverName/tools/:toolName/description',
    updateToolDescription,
  );
  authenticatedRouter.delete(
    '/servers/:serverName/tools/:toolName/description',
    resetToolDescription,
  );
  authenticatedRouter.post('/servers/:serverName/prompts/:promptName/toggle', togglePrompt);
  authenticatedRouter.put(
    '/servers/:serverName/prompts/:promptName/description',
    updatePromptDescription,
  );
  authenticatedRouter.delete(
    '/servers/:serverName/prompts/:promptName/description',
    resetPromptDescription,
  );
  authenticatedRouter.post('/servers/:serverName/resources/:resourceUri/toggle', toggleResource);
  authenticatedRouter.put(
    '/servers/:serverName/resources/:resourceUri/description',
    updateResourceDescription,
  );
  authenticatedRouter.delete(
    '/servers/:serverName/resources/:resourceUri/description',
    resetResourceDescription,
  );
  authenticatedRouter.put('/system-config', updateSystemConfig);
  authenticatedRouter.post('/cache/clear', clearCache);

  // Context Footprint cost routes
  authenticatedRouter.get('/cost/servers', getServerCostsHandler);
  authenticatedRouter.get('/cost/groups', getGroupCostsHandler);

  // Group management routes
  authenticatedRouter.get('/groups', getGroups);
  authenticatedRouter.get('/groups/:id', getGroup);
  authenticatedRouter.post('/groups', createNewGroup);
  authenticatedRouter.post('/groups/batch', batchCreateGroups);
  authenticatedRouter.put('/groups/:id', updateExistingGroup);
  authenticatedRouter.delete('/groups/:id', deleteExistingGroup);
  authenticatedRouter.post('/groups/:id/servers', addServerToExistingGroup);
  authenticatedRouter.delete('/groups/:id/servers/:serverName', removeServerFromExistingGroup);
  authenticatedRouter.get('/groups/:id/servers', getGroupServers);
  // New route for batch updating servers in a group
  authenticatedRouter.put('/groups/:id/servers/batch', updateGroupServersBatch);
  // New routes for server configurations and tool management in groups
  authenticatedRouter.get('/groups/:id/server-configs', getGroupServerConfigs);
  authenticatedRouter.get('/groups/:id/server-configs/:serverName', getGroupServerConfig);
  authenticatedRouter.put('/groups/:id/server-configs/:serverName/tools', updateGroupServerTools);

  // User management routes (admin only)
  authenticatedRouter.get('/users', getUsers);
  authenticatedRouter.get('/users/:username', getUser);
  authenticatedRouter.post('/users', createUser);
  authenticatedRouter.put('/users/:username', updateExistingUser);
  authenticatedRouter.delete('/users/:username', deleteExistingUser);
  authenticatedRouter.get('/users-stats', getUserStats);

  // Bearer authentication key management (admin only)
  authenticatedRouter.get('/auth/keys', getBearerKeys);
  authenticatedRouter.post('/auth/keys', createBearerKey);
  authenticatedRouter.put('/auth/keys/:id', updateBearerKey);
  authenticatedRouter.delete('/auth/keys/:id', deleteBearerKey);

  // Activity routes (database mode only)
  authenticatedRouter.get('/activities/available', checkActivityAvailable);
  authenticatedRouter.get('/activities', getActivities);
  authenticatedRouter.get('/activities/stats', getActivityStats);
  authenticatedRouter.get('/activities/filters', getActivityFilterOptions);
  authenticatedRouter.get('/activities/:id', getActivityById);
  authenticatedRouter.delete('/activities/cleanup', deleteOldActivities);

  // Configuration template routes
  authenticatedRouter.post('/templates/export', templateRateLimiter, auth, exportConfigTemplate);
  authenticatedRouter.get(
    '/templates/export/groups/:id',
    templateRateLimiter,
    auth,
    exportGroupAsTemplate,
  );
  authenticatedRouter.post('/templates/import', templateRateLimiter, auth, importConfigTemplate);

  // Tool management routes
  authenticatedRouter.post('/tools/call/:server', callTool);

  // Prompt management routes
  authenticatedRouter.post('/mcp/:serverName/prompts/:promptName', getPrompt);

  // Built-in prompt management routes
  authenticatedRouter.get('/prompts', listBuiltinPrompts);
  authenticatedRouter.get('/prompts/:id', getBuiltinPrompt);
  authenticatedRouter.post('/prompts', createBuiltinPrompt);
  authenticatedRouter.put('/prompts/:id', updateBuiltinPrompt);
  authenticatedRouter.delete('/prompts/:id', deleteBuiltinPrompt);

  // Testing routes — any authenticated user can test skills against groups/servers
  // they own; sandbox pool/lease infra management stays admin-only.
  authenticatedRouter.get('/testing/models', getTestModels);
  authenticatedRouter.get('/testing/sandbox/pool', requireAdmin, getSandboxPoolStatus);
  authenticatedRouter.post('/testing/sandbox/pool', requireAdmin, provisionSandbox);
  authenticatedRouter.get('/testing/sandbox/leases', requireAdmin, listSandboxLeases);
  authenticatedRouter.post('/testing/sandbox/leases/:id/repair', requireAdmin, repairSandboxLease);
  authenticatedRouter.post('/testing/sandbox/leases/:id/mark-available', requireAdmin, markSandboxLeaseAvailable);
  authenticatedRouter.get('/testing/sessions', listTestSessions);
  authenticatedRouter.post('/testing/sessions', createTestSession);
  authenticatedRouter.get('/testing/sessions/:id', getTestSession);
  authenticatedRouter.post('/testing/sessions/:id/cancel', cancelTestSession);

  // Built-in resource management routes
  authenticatedRouter.get('/resources', listBuiltinResources);
  authenticatedRouter.get('/resources/:id', getBuiltinResource);
  authenticatedRouter.post('/resources', createBuiltinResource);
  authenticatedRouter.put('/resources/:id', updateBuiltinResource);
  authenticatedRouter.delete('/resources/:id', deleteBuiltinResource);
  authenticatedRouter.post('/resources/read', readResource);

  // MCPB upload routes
  authenticatedRouter.post('/mcpb/upload', uploadMiddleware, uploadMcpbFile);

  // Log routes (admin only)
  authenticatedRouter.get('/logs', requireAdmin, getAllLogs);
  authenticatedRouter.delete('/logs', requireAdmin, clearLogs);
  authenticatedRouter.get('/logs/stream', requireAdmin, streamLogs);

  // MCP settings export route
  authenticatedRouter.get('/mcp-settings/export', getMcpSettingsJson);

  router.post(
    '/auth/login',
    [
      check('username', 'Username is required').not().isEmpty(),
      check('password', 'Password is required').not().isEmpty(),
    ],
    login,
  );

  router.post(
    '/auth/register',
    [
      check('username', 'Username is required').not().isEmpty(),
      check('password', 'Password must be at least 6 characters').isLength({ min: 6 }),
    ],
    register,
  );

  router.get('/auth/user', authenticatedRouteRateLimiter, auth, getCurrentUser);

  // Add change password route
  router.post(
    '/auth/change-password',
    authenticatedRouteRateLimiter,
    [
      auth,
      check('currentPassword', 'Current password is required').not().isEmpty(),
      check('newPassword', 'New password must be at least 6 characters').isLength({ min: 6 }),
    ],
    changePassword,
  );

  // Runtime configuration endpoint (no auth required for frontend initialization)
  app.get(`${config.basePath}/config`, getRuntimeConfig);

  // Public configuration endpoint (no auth required to check skipAuth setting)
  app.get(`${config.basePath}/public-config`, getPublicConfig);

  // Dedicated skill address (no auth required) — lets an external agent fetch a
  // single enabled+public skill's rendered instructions directly, without acting
  // as a full MCP client. See docs/module/skill/skill.md.
  app.get(`${config.basePath}/skills/:name`, getSkillContent);

  // Swagger UI, covering two separate specs — no auth required to browse
  // either (like /config above); "Try it out" against the real endpoints
  // still needs a token/bearer key pasted into Swagger UI's Authorize button.
  //
  // Each spec is served from its own plain JSON endpoint (outside the /api
  // auth wall) and Swagger UI is configured with both via `swaggerOptions.urls`
  // (a dropdown to switch between them) rather than embedding either spec
  // object directly into the page: swagger-ui-express keeps the dynamically
  // generated init script in a single shared module-level variable, so two
  // routes each calling `swaggerUi.setup(spec)` per-request could race and
  // serve one spec's init script to the other spec's page under concurrent
  // load. Pointing both at static `url`s instead means `setup()` is only ever
  // called once, at startup, with a fixed config — no per-request state to race.
  app.get(`${config.basePath}/api-docs/tools.json`, async (req, res) => {
    try {
      res.json(await generateOpenAPISpec({}));
    } catch (error) {
      res.status(500).json({
        error: 'Failed to generate OpenAPI specification',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });
  app.get(`${config.basePath}/api-docs/admin.json`, (_req, res) => {
    res.json(adminApiSpec);
  });

  app.use(`${config.basePath}/api-docs`, swaggerUi.serve);
  app.get(
    `${config.basePath}/api-docs`,
    swaggerUi.setup(null, {
      explorer: true,
      swaggerOptions: {
        urls: [
          { url: `${config.basePath}/api-docs/tools.json`, name: 'MCP Tools (REST)' },
          { url: `${config.basePath}/api-docs/admin.json`, name: 'MCPHub Admin API' },
        ],
      },
    }),
  );

  // OpenAPI generation endpoints
  app.get(`${config.basePath}/api/openapi.json`, getOpenAPISpec);
  app.get(`${config.basePath}/api/:name/openapi.json`, getGroupOpenAPISpec);
  app.get(`${config.basePath}/api/openapi/servers`, getOpenAPIServers);
  app.get(`${config.basePath}/api/openapi/stats`, getOpenAPIStats);

  // OpenAPI-compatible tool execution endpoints
  app.get(`${config.basePath}/api/tools/:serverName/:toolName`, executeToolViaOpenAPI);
  app.post(`${config.basePath}/api/tools/:serverName/:toolName`, executeToolViaOpenAPI);
  app.get(`${config.basePath}/api/:name/tools/:serverName/:toolName`, executeToolViaOpenAPI);
  app.post(`${config.basePath}/api/:name/tools/:serverName/:toolName`, executeToolViaOpenAPI);

  app.use(`${config.basePath}/api`, router);
};

export default router;
