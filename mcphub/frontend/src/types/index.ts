// Server status types
export type ServerStatus = 'connecting' | 'connected' | 'disconnected';

// Tool input schema types
export interface ToolInputSchema {
  type: string;
  properties?: Record<string, unknown>;
  required?: string[];
}

// Tool types
export interface Tool {
  name: string;
  description: string;
  defaultDescription?: string;
  hasDescriptionOverride?: boolean;
  inputSchema: ToolInputSchema;
  annotations?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
  enabled?: boolean;
}

// Prompt types
export interface Prompt {
  name: string;
  title?: string;
  description?: string;
  arguments?: Array<{
    name: string;
    title?: string;
    description?: string;
    required?: boolean;
  }>;
  enabled?: boolean;
}

// Resource types
export interface Resource {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  annotations?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
  enabled?: boolean;
}

// Built-in prompt argument definition
export interface PromptArgument {
  name: string;
  title?: string;
  description?: string;
  required?: boolean;
}

// Skill type: 'skill' has resources/tags, 'template' is a simple prompt
export type SkillType = 'skill' | 'template';

// A single acceptance criterion within a skill's expectedOutput rubric — the
// testing agent grades each one independently (pass/fail) after a run finishes.
export interface ExpectedOutputCriterion {
  name: string;
  description?: string;
  expectedValue: string;
  required: boolean;
}

// Built-in prompt / skill defined via configuration
export interface BuiltinPrompt {
  id: string;
  name: string;
  title?: string;
  description?: string;
  template: string;
  arguments?: PromptArgument[];
  expectedOutput?: ExpectedOutputCriterion[];
  enabled?: boolean;
  type?: SkillType;
  resources?: string[];
  tags?: string[];
  owner?: string;
  visibility?: 'private' | 'public';
}

// Resource type: 'safety' for safety rules, 'static' for plain resources
export type ResourceType = 'safety' | 'static';

// Built-in resource defined via configuration
export interface BuiltinResource {
  id: string;
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  content: string;
  enabled?: boolean;
  type?: ResourceType;
  sensitive?: boolean;
  contentRedacted?: boolean;
  owner?: string;
  visibility?: 'private' | 'public';
}

// Model catalog for testing
export interface TestModelOption {
  id: string;
  label: string;
  provider: 'ollama' | 'goose' | 'opencode' | 'claude';
  model: string;
  digest?: string;
  enabled: boolean;
}

export type SandboxLeaseStatus = 'available' | 'leased' | 'resetting' | 'broken';

export interface SandboxLease {
  id: string;
  provider: string;
  containerName: string;
  status: SandboxLeaseStatus;
  testSessionId?: string;
  leasedAt?: string;
  expiresAt?: string;
  lastResetAt?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

// Test session status — mirrors backend TestSessionStatus
export type TestSessionStatus = 'queued' | 'running' | 'passed' | 'failed' | 'error' | 'cancelled';

export interface ToolCallRecord {
  tool: string;
  input: Record<string, unknown>;
  output: string;
  isError: boolean;
  startedAt: string;
  finishedAt: string;
}

// Per-criterion grading outcome — one entry per ExpectedOutputCriterion on the skill.
export interface SelfScoreCriterionResult {
  name: string;
  required: boolean;
  passed: boolean;
  reasoning?: string;
}

export interface TestSession {
  id: string;
  modelId: string;
  skillName: string;
  // Live FK to the builtin prompt (skill) run — undefined if the session predates this
  // field, or if the skill was later deleted (SET NULL). skillName above is unaffected,
  // it's a name snapshot taken at creation time.
  builtinPromptId?: string;
  groupId: string;
  arguments?: Record<string, string>;
  sandboxEnabled?: boolean;
  sandboxLeaseId?: string;
  sandboxProvider?: string;
  status: TestSessionStatus;
  logs?: string;
  result?: string;
  errorMessage?: string;
  toolCalls?: ToolCallRecord[];
  // Populated after the run completes, when the skill declares an expectedOutput.
  // Advisory only — does not affect `status` above.
  selfScoreResults?: SelfScoreCriterionResult[];
  selfScoredAt?: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
  updatedAt: string;
  // optional note attached by user before run
  notes?: string;
}

// Proxychains4 configuration for STDIO servers (Linux/macOS only)
export interface ProxychainsConfig {
  enabled?: boolean; // Enable/disable proxychains4 proxy routing
  type?: 'socks4' | 'socks5' | 'http'; // Proxy protocol type
  host?: string; // Proxy server hostname or IP address
  port?: number; // Proxy server port
  username?: string; // Proxy authentication username (optional)
  password?: string; // Proxy authentication password (optional)
  configPath?: string; // Path to custom proxychains4 configuration file (optional)
}

// Server config types
export interface ServerConfig {
  type?: 'stdio' | 'sse' | 'streamable-http' | 'openapi';
  description?: string;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  headers?: Record<string, string>;
  passthroughHeaders?: string[];
  enabled?: boolean;
  visibility?: 'private' | 'public';
  enableKeepAlive?: boolean; // Enable keep-alive for this server (requires global enable as well)
  keepAliveInterval?: number; // Keep-alive ping interval in milliseconds (default: 60000ms)
  tools?: Record<string, { enabled: boolean; description?: string }>; // Tool-specific configurations with enable/disable state and custom descriptions
  prompts?: Record<string, { enabled: boolean; description?: string }>; // Prompt-specific configurations with enable/disable state and custom descriptions
  options?: {
    timeout?: number; // Request timeout in milliseconds
    resetTimeoutOnProgress?: boolean; // Reset timeout on progress notifications
    maxTotalTimeout?: number; // Maximum total timeout in milliseconds
  }; // MCP request options configuration
  // Proxychains4 proxy configuration for STDIO servers (Linux/macOS only, Windows not supported)
  proxy?: ProxychainsConfig;
  // OpenAPI specific configuration
  openapi?: {
    url?: string; // OpenAPI specification URL
    schema?: Record<string, any>; // Complete OpenAPI JSON schema
    version?: string; // OpenAPI version (default: '3.1.0')
    security?: OpenAPISecurityConfig; // Security configuration for API calls
    passthroughHeaders?: string[]; // Header names to pass through from tool call requests to upstream OpenAPI endpoints
  };
}

// OpenAPI Security Configuration
export interface OpenAPISecurityConfig {
  type: 'none' | 'apiKey' | 'http' | 'oauth2' | 'openIdConnect';
  // API Key authentication
  apiKey?: {
    name: string; // Header/query/cookie name
    in: 'header' | 'query' | 'cookie';
    value: string; // The API key value
  };
  // HTTP authentication (Basic, Bearer, etc.)
  http?: {
    scheme: 'basic' | 'bearer' | 'digest'; // HTTP auth scheme
    bearerFormat?: string; // Bearer token format (e.g., JWT)
    credentials?: string; // Base64 encoded credentials for basic auth or bearer token
  };
  // OAuth2 (simplified - mainly for bearer tokens)
  oauth2?: {
    tokenUrl?: string; // Token endpoint for client credentials flow
    clientId?: string;
    clientSecret?: string;
    scopes?: string[]; // Required scopes
    token?: string; // Pre-obtained access token
    expiresAt?: number; // Access token expiration timestamp in milliseconds
  };
  // OpenID Connect
  openIdConnect?: {
    url: string; // OpenID Connect discovery URL
    clientId?: string;
    clientSecret?: string;
    token?: string; // Pre-obtained ID token
  };
}

// Server types
export interface Server {
  name: string;
  owner?: string;
  visibility?: 'private' | 'public';
  status: ServerStatus;
  error?: string;
  tools?: Tool[];
  prompts?: Prompt[];
  resources?: Resource[];
  config?: ServerConfig;
  enabled?: boolean;
}

// Group types
// Group server configuration - supports tool selection
export interface IGroupServerConfig {
  name: string; // Server name
  tools?: string[] | 'all'; // Array of specific tool names to include, or 'all' for all tools (default: 'all')
  prompts?: string[] | 'all'; // Array of specific prompt names to include, or 'all' for all prompts (default: 'all')
  resources?: string[] | 'all'; // Array of specific resource URIs to include, or 'all' for all resources (default: 'all')
}

export interface Group {
  id: string;
  name: string;
  description?: string;
  servers: string[] | IGroupServerConfig[]; // Supports both old and new format
}

// Environment variable types
export interface EnvVar {
  key: string;
  value: string;
}

// Form data types
export interface ServerFormData {
  name: string;
  description?: string;
  url: string;
  command: string;
  arguments: string;
  args?: string[]; // Added explicit args field
  type?: 'stdio' | 'sse' | 'streamable-http' | 'openapi'; // Added type field with openapi support
  env: EnvVar[];
  headers: EnvVar[];
  passthroughHeaders?: string;
  visibility?: 'private' | 'public';
  options?: {
    timeout?: number;
    resetTimeoutOnProgress?: boolean;
    maxTotalTimeout?: number;
  };
  keepAlive?: {
    enabled?: boolean;
    interval?: number;
  };
  // OpenAPI specific fields
  openapi?: {
    url?: string;
    schema?: string; // JSON schema as string for form input
    inputMode?: 'url' | 'schema'; // Mode to determine input type
    version?: string;
    securityType?: 'none' | 'apiKey' | 'http' | 'oauth2' | 'openIdConnect';
    // API Key fields
    apiKeyName?: string;
    apiKeyIn?: 'header' | 'query' | 'cookie';
    apiKeyValue?: string;
    // HTTP auth fields
    httpScheme?: 'basic' | 'bearer' | 'digest';
    httpCredentials?: string;
    // OAuth2 fields
    oauth2TokenUrl?: string;
    oauth2ClientId?: string;
    oauth2ClientSecret?: string;
    oauth2Token?: string;
    // OpenID Connect fields
    openIdConnectUrl?: string;
    openIdConnectClientId?: string;
    openIdConnectClientSecret?: string;
    openIdConnectToken?: string;
    // Passthrough headers
    passthroughHeaders?: string; // Comma-separated list of header names
  };
}

// Group form data types
export interface GroupFormData {
  name: string;
  description: string;
  servers: string[] | IGroupServerConfig[]; // Updated to support new format
}

// API response types
export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
}

// Bearer authentication key configuration (frontend view model)
export type BearerKeyAccessType = 'all' | 'groups';
export type BearerKeyKind = 'system' | 'user';

export interface BearerKey {
  id: string;
  name: string;
  token: string;
  enabled: boolean;
  kind?: BearerKeyKind;
  owner?: string;
  accessType: BearerKeyAccessType;
  allowedGroups?: string[];
}

// Auth types
export interface IUser {
  id?: string;
  username: string;
  isAdmin?: boolean;
  permissions?: string[];
}

// User management types
export interface User {
  username: string;
  isAdmin: boolean;
  email?: string;
}

export interface UserFormData {
  username: string;
  password: string;
  isAdmin: boolean;
  email?: string;
}

export interface UserUpdateData {
  isAdmin?: boolean;
  newPassword?: string;
  email?: string;
}

export interface UserStats {
  totalUsers: number;
  adminUsers: number;
  regularUsers: number;
}

export interface AuthState {
  isAuthenticated: boolean;
  user: IUser | null;
  loading: boolean;
  error: string | null;
}

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface RegisterCredentials extends LoginCredentials {
  isAdmin?: boolean;
}

export interface ChangePasswordCredentials {
  currentPassword: string;
  newPassword: string;
}

export interface AuthResponse {
  success: boolean;
  token?: string;
  user?: IUser;
  message?: string;
  isUsingDefaultPassword?: boolean;
}

// Activity types for tool call tracking
export type ActivityStatus = 'success' | 'error';

export interface Activity {
  id: string;
  timestamp: string;
  server: string;
  tool: string;
  duration: number;
  status: ActivityStatus;
  input?: string;
  output?: string;
  group?: string;
  username?: string;
  keyId?: string;
  keyName?: string;
  sourceIp?: string;
  errorMessage?: string;
}

export interface ActivityStats {
  totalCalls: number;
  successCount: number;
  errorCount: number;
  avgDuration: number;
}

export interface ActivityFilter {
  server?: string;
  tool?: string;
  status?: ActivityStatus;
  group?: string;
  username?: string;
  keyId?: string;
  keyName?: string;
  startDate?: string;
  endDate?: string;
}

export interface ActivityFilterOptions {
  servers: string[];
  tools: string[];
  groups: string[];
  usernames: string[];
  keyNames: string[];
}

// Configuration template types for team sharing
export interface ConfigTemplate {
  version: string;
  name: string;
  description?: string;
  createdAt: string;
  servers: Record<string, TemplateServerConfig>;
  groups: TemplateGroup[];
  requiredEnvVars: string[];
}

export interface TemplateServerConfig {
  type?: ServerConfig['type'];
  description?: string;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  headers?: Record<string, string>;
  passthroughHeaders?: string[];
  enabled?: boolean;
  enableKeepAlive?: boolean;
  keepAliveInterval?: number;
  tools?: Record<string, { enabled: boolean; description?: string }>;
  prompts?: Record<string, { enabled: boolean; description?: string }>;
  resources?: Record<string, { enabled: boolean; description?: string }>;
  options?: ServerConfig['options'];
  proxy?: ProxychainsConfig;
  openapi?: {
    url?: string;
    schema?: Record<string, any>;
    version?: string;
    security?: OpenAPISecurityConfig;
    passthroughHeaders?: string[];
  };
}

export interface TemplateGroup {
  name: string;
  description?: string;
  servers: IGroupServerConfig[];
}

export interface TemplateImportResult {
  success: boolean;
  serversCreated: number;
  serversSkipped: number;
  groupsCreated: number;
  groupsSkipped: number;
  requiredEnvVars: string[];
  details: TemplateImportDetail[];
}

export interface TemplateImportDetail {
  type: 'server' | 'group';
  name: string;
  action: 'created' | 'skipped' | 'failed';
  message?: string;
}

// Context Footprint cost DTOs
export interface ItemCost {
  kind: 'tool' | 'prompt' | 'resource';
  name: string;
  cost: number;
  enabled: boolean;
}

export interface ServerCost {
  name: string;
  connected: boolean;
  exposed: number;
  gross: number;
  items: ItemCost[];
}

export interface GroupCost {
  id: string;
  name: string;
  connectedCount: number;
  totalCount: number;
  direct: { exposed: number; gross: number };
}
