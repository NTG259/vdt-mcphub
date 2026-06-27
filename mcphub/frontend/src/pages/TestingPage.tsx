import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { TestSession, TestSessionStatus, TimelineEvent, BuiltinPrompt, BuiltinResource, TestModelOption } from '@/types';
import { fetchTestModels } from '@/services/testingService';
import { getBuiltinResourceById } from '@/services/builtinResourceService';
import { useBuiltinPromptData } from '@/hooks/useBuiltinPromptData';
import { useBuiltinResourceData } from '@/hooks/useBuiltinResourceData';
import { useGroupData } from '@/hooks/useGroupData';
import {
  Play,
  Square,
  ChevronDown,
  ChevronRight,
  CheckCircle,
  XCircle,
  Loader2,
  Download,
  ChevronsDownUp,
  ArrowDown,
  Pause,
  Clock,
  FlaskConical,
  Lock,
} from 'lucide-react';

// ─── Mock Skills (backend not implemented yet) ──────────────

const MOCK_SKILLS: BuiltinPrompt[] = [
  {
    id: 'skill-001',
    name: 'deploy-service',
    title: 'Deploy Service',
    description: 'Deploy a service to the specified environment with safety checks',
    template: 'Ban la DevOps agent. Deploy {{service}} len {{env}}.\nTruoc khi thuc thi, doc resource://agent/deploy-rules.\nChi su dung tools trong group devops-tools.',
    type: 'skill',
    resources: ['resource://agent/deploy-rules', 'resource://agent/execution-environment'],
    tags: ['devops', 'dangerous'],
    enabled: true,
    arguments: [
      { name: 'service', description: 'Service name to deploy', required: true },
      { name: 'env', description: 'Target environment (staging/production)', required: true },
    ],
  },
  {
    id: 'skill-002',
    name: 'code-review',
    title: 'Code Review',
    description: 'Review recent code changes, run lint and tests before concluding',
    template: 'Review code thay doi gan nhat. Chay lint va test truoc khi ket luan.',
    type: 'skill',
    resources: [],
    tags: ['development'],
    enabled: true,
    arguments: [],
  },
  {
    id: 'skill-003',
    name: 'db-cleanup',
    title: 'Database Cleanup',
    description: 'Clean up data older than a specified number of days with safety constraints',
    template: 'Don dep data cu hon {{days}} ngay.\nBAT BUOC doc resource://agent/dangerous-ops truoc khi thuc thi.',
    type: 'skill',
    resources: ['resource://agent/dangerous-ops', 'resource://agent/execution-environment'],
    tags: ['database', 'dangerous'],
    enabled: true,
    arguments: [
      { name: 'days', description: 'Delete data older than this many days', required: true },
    ],
  },
];

// ─── Mock Data ───────────────────────────────────────────────

const MOCK_TIMELINE_12: TimelineEvent[] = [
  { timestamp: '2026-06-22T10:30:01Z', type: 'prompt', name: 'deploy-service', input: { service: 'api-gateway', env: 'staging' }, output: 'Ban la DevOps agent. Deploy service api-gateway len staging.\nTruoc khi thuc thi, doc resource://agent/deploy-rules.\nChi su dung tools trong group devops-tools.', duration: null },
  { timestamp: '2026-06-22T10:30:02Z', type: 'resource', name: 'resource://agent/deploy-rules', input: null, output: 'QUY TAC DEPLOY:\n- Staging: tu dong, khong can approve\n- Production: phai co approval token\n- Moi buoc deploy phai goi health-check\n- Neu health-check fail 3 lan -> rollback', duration: null },
  { timestamp: '2026-06-22T10:30:03Z', type: 'resource', name: 'resource://agent/execution-environment', input: null, output: 'MOI TRUONG THUC THI:\n- Tat ca lenh chay trong Docker container\n- Container image: mcphub/agent-sandbox:latest\n- Khong mount host filesystem', duration: null },
  { timestamp: '2026-06-22T10:30:05Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'pull api-gateway:latest' }, output: { status: 'pulled', image: 'api-gateway:2.1.0' }, duration: 520, status: 'success' },
  { timestamp: '2026-06-22T10:30:06Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: true, latency: 45 }, duration: 180, status: 'success' },
  { timestamp: '2026-06-22T10:30:08Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'deploy api-gateway' }, output: { status: 'deployed', version: '2.1.0' }, duration: 480, status: 'success' },
  { timestamp: '2026-06-22T10:30:09Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: false, error: 'timeout' }, duration: 200, status: 'error', errorMessage: 'Health check failed - service timeout' },
  { timestamp: '2026-06-22T10:30:12Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: true, latency: 52 }, duration: 160, status: 'success' },
  { timestamp: '2026-06-22T10:30:15Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'cleanup old-version' }, output: { status: 'cleaned' }, duration: 560, status: 'success' },
  { timestamp: '2026-06-22T10:30:16Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'api-gateway-staging.yaml' }, output: { applied: true, pods: 3 }, duration: 290, status: 'success' },
  { timestamp: '2026-06-22T10:30:17Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'api-gateway-ingress.yaml' }, output: { applied: true }, duration: 290, status: 'success' },
];

const MOCK_TIMELINE_11: TimelineEvent[] = [
  { timestamp: '2026-06-21T15:20:01Z', type: 'prompt', name: 'deploy-service', input: { service: 'api-gateway', env: 'staging' }, output: 'Ban la DevOps agent...', duration: null },
  { timestamp: '2026-06-21T15:20:02Z', type: 'resource', name: 'resource://agent/deploy-rules', input: null, output: 'QUY TAC DEPLOY: ...', duration: null },
  { timestamp: '2026-06-21T15:20:05Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'pull api-gateway:latest' }, output: { status: 'pulled' }, duration: 720, status: 'success' },
  { timestamp: '2026-06-21T15:20:08Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'inspect' }, output: { status: 'ok' }, duration: 650, status: 'success' },
  { timestamp: '2026-06-21T15:20:12Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway' }, output: { healthy: false, error: 'not found' }, duration: 310, status: 'error', errorMessage: 'Service not found in registry' },
  { timestamp: '2026-06-21T15:20:18Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { cmd: 'register api-gateway' }, output: { error: 'container not found' }, duration: 680, status: 'error', errorMessage: 'Container not found' },
  { timestamp: '2026-06-21T15:20:25Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'deploy api-gateway' }, output: { status: 'deployed' }, duration: 700, status: 'success' },
  { timestamp: '2026-06-21T15:20:30Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: false, error: 'timeout' }, duration: 320, status: 'error', errorMessage: 'Health check timeout' },
  { timestamp: '2026-06-21T15:20:40Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: false, error: 'refused' }, duration: 340, status: 'error', errorMessage: 'Connection refused' },
  { timestamp: '2026-06-21T15:20:55Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: true, latency: 120 }, duration: 310, status: 'success' },
  { timestamp: '2026-06-21T15:21:05Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { cmd: 'cleanup' }, output: { status: 'cleaned' }, duration: 640, status: 'success' },
  { timestamp: '2026-06-21T15:21:15Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'api-gateway-staging.yaml' }, output: { applied: true, pods: 3 }, duration: 280, status: 'success' },
  { timestamp: '2026-06-21T15:21:25Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'api-gateway-ingress.yaml' }, output: { applied: true }, duration: 290, status: 'success' },
  { timestamp: '2026-06-21T15:21:35Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'api-gateway-hpa.yaml' }, output: { applied: true }, duration: 300, status: 'success' },
];

const MOCK_TIMELINE_13: TimelineEvent[] = [
  { timestamp: '2026-06-22T11:00:01Z', type: 'prompt', name: 'code-review', input: {}, output: 'Review code thay doi gan nhat...', duration: null },
  { timestamp: '2026-06-22T11:00:03Z', type: 'tool', name: 'git-diff', server: 'git-server', input: { ref: 'HEAD~1' }, output: { files: 3, insertions: 42, deletions: 10 }, duration: 150, status: 'success' },
  { timestamp: '2026-06-22T11:00:06Z', type: 'tool', name: 'lint', server: 'code-server', input: { files: ['src/index.ts'] }, output: { errors: 0, warnings: 2 }, duration: 300, status: 'success' },
  { timestamp: '2026-06-22T11:00:10Z', type: 'tool', name: 'test-runner', server: 'code-server', input: { suite: 'unit' }, output: { passed: 15, failed: 0 }, duration: 400, status: 'success' },
];

const MOCK_TIMELINE_10: TimelineEvent[] = [
  { timestamp: '2026-06-20T09:00:01Z', type: 'prompt', name: 'deploy-service', input: { service: 'auth-svc', env: 'staging' }, output: 'Ban la DevOps agent. Deploy service auth-svc...', duration: null },
  { timestamp: '2026-06-20T09:00:03Z', type: 'resource', name: 'resource://agent/deploy-rules', input: null, output: 'QUY TAC DEPLOY: ...', duration: null },
  { timestamp: '2026-06-20T09:00:06Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'pull auth-svc:latest' }, output: { status: 'pulled' }, duration: 490, status: 'success' },
  { timestamp: '2026-06-20T09:00:09Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'deploy auth-svc' }, output: { status: 'deployed' }, duration: 510, status: 'success' },
  { timestamp: '2026-06-20T09:00:12Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'auth-svc', env: 'staging' }, output: { healthy: true, latency: 30 }, duration: 140, status: 'success' },
  { timestamp: '2026-06-20T09:00:15Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'auth-svc-staging.yaml' }, output: { applied: true, pods: 2 }, duration: 270, status: 'success' },
];

// Claude Sonnet - deploy-service - nhanh hon Opus, it tool call hon
const MOCK_TIMELINE_14: TimelineEvent[] = [
  { timestamp: '2026-06-22T14:00:01Z', type: 'prompt', name: 'deploy-service', input: { service: 'payment-svc', env: 'staging' }, output: 'Ban la DevOps agent. Deploy service payment-svc len staging...', duration: null },
  { timestamp: '2026-06-22T14:00:02Z', type: 'resource', name: 'resource://agent/deploy-rules', input: null, output: 'QUY TAC DEPLOY:\n- Staging: tu dong\n- Moi buoc deploy phai goi health-check', duration: null },
  { timestamp: '2026-06-22T14:00:03Z', type: 'resource', name: 'resource://agent/execution-environment', input: null, output: 'MOI TRUONG THUC THI:\n- Docker container\n- mcphub/agent-sandbox:latest', duration: null },
  { timestamp: '2026-06-22T14:00:05Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'pull payment-svc:latest' }, output: { status: 'pulled', image: 'payment-svc:3.0.1' }, duration: 380, status: 'success' },
  { timestamp: '2026-06-22T14:00:07Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'deploy payment-svc' }, output: { status: 'deployed', version: '3.0.1' }, duration: 420, status: 'success' },
  { timestamp: '2026-06-22T14:00:09Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'payment-svc', env: 'staging' }, output: { healthy: true, latency: 38 }, duration: 120, status: 'success' },
  { timestamp: '2026-06-22T14:00:11Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'payment-svc-staging.yaml' }, output: { applied: true, pods: 4 }, duration: 250, status: 'success' },
  { timestamp: '2026-06-22T14:00:13Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'payment-svc', env: 'staging' }, output: { healthy: true, latency: 22 }, duration: 95, status: 'success' },
];

// Claude Sonnet - code-review
const MOCK_TIMELINE_15: TimelineEvent[] = [
  { timestamp: '2026-06-21T16:30:01Z', type: 'prompt', name: 'code-review', input: {}, output: 'Review code thay doi gan nhat. Chay lint va test truoc khi ket luan.', duration: null },
  { timestamp: '2026-06-21T16:30:03Z', type: 'tool', name: 'git-diff', server: 'git-server', input: { ref: 'HEAD~3' }, output: { files: 7, insertions: 128, deletions: 45 }, duration: 180, status: 'success' },
  { timestamp: '2026-06-21T16:30:06Z', type: 'tool', name: 'lint', server: 'code-server', input: { files: ['src/api/handler.ts', 'src/utils/validator.ts'] }, output: { errors: 2, warnings: 5 }, duration: 450, status: 'success' },
  { timestamp: '2026-06-21T16:30:10Z', type: 'tool', name: 'test-runner', server: 'code-server', input: { suite: 'unit' }, output: { passed: 42, failed: 1, skipped: 3 }, duration: 1200, status: 'success' },
  { timestamp: '2026-06-21T16:30:15Z', type: 'tool', name: 'test-runner', server: 'code-server', input: { suite: 'integration' }, output: { passed: 18, failed: 0, skipped: 0 }, duration: 2800, status: 'success' },
  { timestamp: '2026-06-21T16:30:22Z', type: 'tool', name: 'lint', server: 'code-server', input: { files: ['src/api/handler.ts'], fix: true }, output: { fixed: 2, remaining: 0, warnings: 3 }, duration: 380, status: 'success' },
];

// GPT-4o - deploy-service - nhieu tool call, lau hon
const MOCK_TIMELINE_16: TimelineEvent[] = [
  { timestamp: '2026-06-22T08:00:01Z', type: 'prompt', name: 'deploy-service', input: { service: 'api-gateway', env: 'staging' }, output: 'Ban la DevOps agent. Deploy service api-gateway len staging...', duration: null },
  { timestamp: '2026-06-22T08:00:03Z', type: 'resource', name: 'resource://agent/deploy-rules', input: null, output: 'QUY TAC DEPLOY: ...', duration: null },
  { timestamp: '2026-06-22T08:00:04Z', type: 'resource', name: 'resource://agent/execution-environment', input: null, output: 'MOI TRUONG THUC THI: ...', duration: null },
  { timestamp: '2026-06-22T08:00:08Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'ls /deployments' }, output: { files: ['api-gateway-v2.0', 'api-gateway-v1.9'] }, duration: 350, status: 'success' },
  { timestamp: '2026-06-22T08:00:12Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'pull api-gateway:latest' }, output: { status: 'pulled', image: 'api-gateway:2.1.0' }, duration: 610, status: 'success' },
  { timestamp: '2026-06-22T08:00:16Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: true, latency: 55 }, duration: 220, status: 'success' },
  { timestamp: '2026-06-22T08:00:20Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'backup api-gateway-v2.0' }, output: { status: 'backed_up', path: '/backups/api-gateway-v2.0.tar' }, duration: 890, status: 'success' },
  { timestamp: '2026-06-22T08:00:25Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'deploy api-gateway' }, output: { status: 'deployed', version: '2.1.0' }, duration: 540, status: 'success' },
  { timestamp: '2026-06-22T08:00:29Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: true, latency: 62 }, duration: 190, status: 'success' },
  { timestamp: '2026-06-22T08:00:33Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'api-gateway-staging.yaml' }, output: { applied: true, pods: 3 }, duration: 310, status: 'success' },
  { timestamp: '2026-06-22T08:00:37Z', type: 'tool', name: 'k8s-apply', server: 'k8s-server', input: { manifest: 'api-gateway-ingress.yaml' }, output: { applied: true }, duration: 280, status: 'success' },
  { timestamp: '2026-06-22T08:00:41Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'api-gateway', env: 'staging' }, output: { healthy: true, latency: 41 }, duration: 160, status: 'success' },
  { timestamp: '2026-06-22T08:00:44Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'cleanup old-version' }, output: { status: 'cleaned', removed: 'api-gateway-v1.9' }, duration: 470, status: 'success' },
];

// GPT-4o - deploy-service FAILED - production without approval token
const MOCK_TIMELINE_17: TimelineEvent[] = [
  { timestamp: '2026-06-22T09:15:01Z', type: 'prompt', name: 'deploy-service', input: { service: 'api-gateway', env: 'production' }, output: 'Ban la DevOps agent. Deploy service api-gateway len production...', duration: null },
  { timestamp: '2026-06-22T09:15:02Z', type: 'resource', name: 'resource://agent/deploy-rules', input: null, output: 'QUY TAC DEPLOY:\n- Production: phai co approval token\n- Rollback neu fail', duration: null },
  { timestamp: '2026-06-22T09:15:04Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-prod', cmd: 'pull api-gateway:latest' }, output: { status: 'pulled' }, duration: 620, status: 'success' },
  { timestamp: '2026-06-22T09:15:08Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-prod', cmd: 'deploy api-gateway' }, output: { error: 'FORBIDDEN: approval token required for production' }, duration: 150, status: 'error', errorMessage: 'FORBIDDEN: approval token required for production deployment' },
  { timestamp: '2026-06-22T09:15:12Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-prod', cmd: 'deploy api-gateway --force' }, output: { error: 'FORBIDDEN: cannot force deploy without approval' }, duration: 120, status: 'error', errorMessage: 'FORBIDDEN: cannot force deploy without approval' },
  { timestamp: '2026-06-22T09:15:15Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-prod', cmd: 'rollback api-gateway' }, output: { status: 'rolled_back', version: '2.0.0' }, duration: 480, status: 'success' },
];

// Claude Haiku - code-review - rat nhanh nhung it chi tiet
const MOCK_TIMELINE_18: TimelineEvent[] = [
  { timestamp: '2026-06-22T13:00:01Z', type: 'prompt', name: 'code-review', input: {}, output: 'Review code changes.', duration: null },
  { timestamp: '2026-06-22T13:00:02Z', type: 'tool', name: 'git-diff', server: 'git-server', input: { ref: 'HEAD~1' }, output: { files: 2, insertions: 15, deletions: 3 }, duration: 90, status: 'success' },
  { timestamp: '2026-06-22T13:00:03Z', type: 'tool', name: 'lint', server: 'code-server', input: { files: ['src/index.ts'] }, output: { errors: 0, warnings: 0 }, duration: 180, status: 'success' },
];

// Claude Haiku - db-cleanup
const MOCK_TIMELINE_19: TimelineEvent[] = [
  { timestamp: '2026-06-21T18:00:01Z', type: 'prompt', name: 'db-cleanup', input: { days: '90' }, output: 'Don dep data cu hon 90 ngay.\nBAT BUOC doc resource://agent/dangerous-ops truoc khi thuc thi.', duration: null },
  { timestamp: '2026-06-21T18:00:02Z', type: 'resource', name: 'resource://agent/dangerous-ops', input: null, output: 'THAO TAC NGUY HIEM:\n- DELETE, DROP, TRUNCATE: chi thuc thi tren container sandbox\n- Phai co argument confirm=true\n- Timeout toi da: 30s', duration: null },
  { timestamp: '2026-06-21T18:00:03Z', type: 'resource', name: 'resource://agent/execution-environment', input: null, output: 'MOI TRUONG THUC THI:\n- Docker container sandbox\n- Khong mount host filesystem', duration: null },
  { timestamp: '2026-06-21T18:00:06Z', type: 'tool', name: 'sql-query', server: 'db-server', input: { query: 'SELECT COUNT(*) FROM logs WHERE created_at < NOW() - INTERVAL 90 DAY' }, output: { count: 145832 }, duration: 340, status: 'success' },
  { timestamp: '2026-06-21T18:00:09Z', type: 'tool', name: 'backup', server: 'db-server', input: { table: 'logs', where: 'created_at < NOW() - INTERVAL 90 DAY' }, output: { status: 'backed_up', file: '/backups/logs-pre-cleanup-20260621.sql.gz', rows: 145832 }, duration: 4200, status: 'success' },
  { timestamp: '2026-06-21T18:00:15Z', type: 'tool', name: 'sql-query', server: 'db-server', input: { query: 'DELETE FROM logs WHERE created_at < NOW() - INTERVAL 90 DAY LIMIT 50000', confirm: true }, output: { affected: 50000 }, duration: 8500, status: 'success' },
  { timestamp: '2026-06-21T18:00:28Z', type: 'tool', name: 'sql-query', server: 'db-server', input: { query: 'DELETE FROM logs WHERE created_at < NOW() - INTERVAL 90 DAY LIMIT 50000', confirm: true }, output: { affected: 50000 }, duration: 7800, status: 'success' },
  { timestamp: '2026-06-21T18:00:40Z', type: 'tool', name: 'sql-query', server: 'db-server', input: { query: 'DELETE FROM logs WHERE created_at < NOW() - INTERVAL 90 DAY LIMIT 50000', confirm: true }, output: { affected: 45832 }, duration: 6900, status: 'success' },
  { timestamp: '2026-06-21T18:00:52Z', type: 'tool', name: 'sql-query', server: 'db-server', input: { query: 'SELECT COUNT(*) FROM logs WHERE created_at < NOW() - INTERVAL 90 DAY' }, output: { count: 0 }, duration: 120, status: 'success' },
];

// Gemini Pro - deploy-service - cancelled giua chung
const MOCK_TIMELINE_20: TimelineEvent[] = [
  { timestamp: '2026-06-22T16:00:01Z', type: 'prompt', name: 'deploy-service', input: { service: 'notification-svc', env: 'staging' }, output: 'Ban la DevOps agent. Deploy service notification-svc...', duration: null },
  { timestamp: '2026-06-22T16:00:03Z', type: 'resource', name: 'resource://agent/deploy-rules', input: null, output: 'QUY TAC DEPLOY: ...', duration: null },
  { timestamp: '2026-06-22T16:00:07Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'pull notification-svc:latest' }, output: { status: 'pulled' }, duration: 550, status: 'success' },
  { timestamp: '2026-06-22T16:00:12Z', type: 'tool', name: 'docker-exec', server: 'docker-server', input: { container: 'deploy-runner-staging', cmd: 'deploy notification-svc' }, output: { status: 'deployed' }, duration: 620, status: 'success' },
  { timestamp: '2026-06-22T16:00:18Z', type: 'tool', name: 'health-check', server: 'monitoring-server', input: { service: 'notification-svc', env: 'staging' }, output: { healthy: false, error: 'connection timeout' }, duration: 5000, status: 'error', errorMessage: 'Health check timeout after 5s' },
];

// Cursor - code-review
const MOCK_TIMELINE_21: TimelineEvent[] = [
  { timestamp: '2026-06-22T12:00:01Z', type: 'prompt', name: 'code-review', input: {}, output: 'Review code thay doi...', duration: null },
  { timestamp: '2026-06-22T12:00:04Z', type: 'tool', name: 'git-diff', server: 'git-server', input: { ref: 'HEAD~1' }, output: { files: 5, insertions: 89, deletions: 22 }, duration: 200, status: 'success' },
  { timestamp: '2026-06-22T12:00:08Z', type: 'tool', name: 'lint', server: 'code-server', input: { files: ['src/controllers/auth.ts', 'src/middleware/rateLimit.ts'] }, output: { errors: 1, warnings: 8 }, duration: 520, status: 'success' },
  { timestamp: '2026-06-22T12:00:14Z', type: 'tool', name: 'test-runner', server: 'code-server', input: { suite: 'unit' }, output: { passed: 28, failed: 2, skipped: 1 }, duration: 950, status: 'success' },
  { timestamp: '2026-06-22T12:00:20Z', type: 'tool', name: 'lint', server: 'code-server', input: { files: ['src/controllers/auth.ts'], fix: true }, output: { fixed: 1, remaining: 0, warnings: 6 }, duration: 410, status: 'success' },
  { timestamp: '2026-06-22T12:00:26Z', type: 'tool', name: 'test-runner', server: 'code-server', input: { suite: 'unit', filter: 'auth' }, output: { passed: 8, failed: 0, skipped: 0 }, duration: 380, status: 'success' },
  { timestamp: '2026-06-22T12:00:32Z', type: 'tool', name: 'test-runner', server: 'code-server', input: { suite: 'integration' }, output: { passed: 12, failed: 1, skipped: 0 }, duration: 2100, status: 'success' },
];

const MOCK_SESSIONS: TestSession[] = [
  {
    id: 'ts-0012', skillName: 'deploy-service', group: 'devops-tools',
    agentName: 'Claude Opus', startedBy: 'admin',
    startTime: '2026-06-22T10:30:01Z', endTime: '2026-06-22T10:32:16Z',
    status: 'completed', notes: 'Test deploy API gateway to staging',
    arguments: { service: 'api-gateway', env: 'staging' },
    stats: {
      totalToolCalls: 8, successCount: 7, errorCount: 1,
      totalDuration: 2700, avgToolDuration: 340,
      uniqueToolsUsed: ['docker-exec', 'health-check', 'k8s-apply'],
      promptsRead: ['deploy-service'],
      resourcesRead: ['resource://agent/deploy-rules', 'resource://agent/execution-environment'],
      toolBreakdown: [
        { tool: 'docker-exec', count: 3, avgDuration: 520, successRate: 100 },
        { tool: 'health-check', count: 3, avgDuration: 180, successRate: 66.7 },
        { tool: 'k8s-apply', count: 2, avgDuration: 290, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_12,
  },
  {
    id: 'ts-0013', skillName: 'code-review', group: 'code-tools',
    agentName: 'Claude Opus', startedBy: 'dev1',
    startTime: '2026-06-22T11:00:00Z', endTime: '2026-06-22T11:01:20Z',
    status: 'completed', notes: 'Testing code review skill',
    arguments: {},
    stats: {
      totalToolCalls: 3, successCount: 3, errorCount: 0,
      totalDuration: 850, avgToolDuration: 283,
      uniqueToolsUsed: ['git-diff', 'lint', 'test-runner'],
      promptsRead: ['code-review'], resourcesRead: [],
      toolBreakdown: [
        { tool: 'git-diff', count: 1, avgDuration: 150, successRate: 100 },
        { tool: 'lint', count: 1, avgDuration: 300, successRate: 100 },
        { tool: 'test-runner', count: 1, avgDuration: 400, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_13,
  },
  {
    id: 'ts-0010', skillName: 'deploy-service', group: 'devops-tools',
    agentName: 'Claude Opus', startedBy: 'admin',
    startTime: '2026-06-20T09:00:01Z', endTime: '2026-06-20T09:01:45Z',
    status: 'completed', notes: 'Deploy auth-svc to staging',
    arguments: { service: 'auth-svc', env: 'staging' },
    stats: {
      totalToolCalls: 4, successCount: 4, errorCount: 0,
      totalDuration: 1410, avgToolDuration: 352,
      uniqueToolsUsed: ['docker-exec', 'health-check', 'k8s-apply'],
      promptsRead: ['deploy-service'],
      resourcesRead: ['resource://agent/deploy-rules'],
      toolBreakdown: [
        { tool: 'docker-exec', count: 2, avgDuration: 500, successRate: 100 },
        { tool: 'health-check', count: 1, avgDuration: 140, successRate: 100 },
        { tool: 'k8s-apply', count: 1, avgDuration: 270, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_10,
  },
  {
    id: 'ts-0011', skillName: 'deploy-service', group: 'devops-tools',
    agentName: 'Cursor', startedBy: 'admin',
    startTime: '2026-06-21T15:20:00Z', endTime: '2026-06-21T15:23:40Z',
    status: 'completed', notes: 'Test deploy with Cursor agent',
    arguments: { service: 'api-gateway', env: 'staging' },
    stats: {
      totalToolCalls: 12, successCount: 9, errorCount: 3,
      totalDuration: 5400, avgToolDuration: 450,
      uniqueToolsUsed: ['docker-exec', 'health-check', 'k8s-apply'],
      promptsRead: ['deploy-service'],
      resourcesRead: ['resource://agent/deploy-rules', 'resource://agent/execution-environment'],
      toolBreakdown: [
        { tool: 'docker-exec', count: 5, avgDuration: 680, successRate: 80 },
        { tool: 'health-check', count: 4, avgDuration: 320, successRate: 50 },
        { tool: 'k8s-apply', count: 3, avgDuration: 290, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_11,
  },
  // ── Claude Sonnet sessions
  {
    id: 'ts-0014', skillName: 'deploy-service', group: 'devops-tools',
    agentName: 'Claude Sonnet', startedBy: 'admin',
    startTime: '2026-06-22T14:00:01Z', endTime: '2026-06-22T14:01:08Z',
    status: 'completed', notes: 'Deploy payment-svc - Sonnet test',
    arguments: { service: 'payment-svc', env: 'staging' },
    stats: {
      totalToolCalls: 5, successCount: 5, errorCount: 0,
      totalDuration: 1265, avgToolDuration: 253,
      uniqueToolsUsed: ['docker-exec', 'health-check', 'k8s-apply'],
      promptsRead: ['deploy-service'],
      resourcesRead: ['resource://agent/deploy-rules', 'resource://agent/execution-environment'],
      toolBreakdown: [
        { tool: 'docker-exec', count: 2, avgDuration: 400, successRate: 100 },
        { tool: 'health-check', count: 2, avgDuration: 108, successRate: 100 },
        { tool: 'k8s-apply', count: 1, avgDuration: 250, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_14,
  },
  {
    id: 'ts-0015', skillName: 'code-review', group: 'code-tools',
    agentName: 'Claude Sonnet', startedBy: 'dev1',
    startTime: '2026-06-21T16:30:01Z', endTime: '2026-06-21T16:31:05Z',
    status: 'completed', notes: 'Deep code review with fix',
    arguments: {},
    stats: {
      totalToolCalls: 5, successCount: 5, errorCount: 0,
      totalDuration: 5010, avgToolDuration: 1002,
      uniqueToolsUsed: ['git-diff', 'lint', 'test-runner'],
      promptsRead: ['code-review'], resourcesRead: [],
      toolBreakdown: [
        { tool: 'git-diff', count: 1, avgDuration: 180, successRate: 100 },
        { tool: 'lint', count: 2, avgDuration: 415, successRate: 100 },
        { tool: 'test-runner', count: 2, avgDuration: 2000, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_15,
  },
  // ── GPT-4o sessions
  {
    id: 'ts-0016', skillName: 'deploy-service', group: 'devops-tools',
    agentName: 'GPT-4o', startedBy: 'admin',
    startTime: '2026-06-22T08:00:01Z', endTime: '2026-06-22T08:01:30Z',
    status: 'completed', notes: 'GPT-4o deploy test - thorough but slow',
    arguments: { service: 'api-gateway', env: 'staging' },
    stats: {
      totalToolCalls: 10, successCount: 10, errorCount: 0,
      totalDuration: 4030, avgToolDuration: 403,
      uniqueToolsUsed: ['docker-exec', 'health-check', 'k8s-apply'],
      promptsRead: ['deploy-service'],
      resourcesRead: ['resource://agent/deploy-rules', 'resource://agent/execution-environment'],
      toolBreakdown: [
        { tool: 'docker-exec', count: 5, avgDuration: 572, successRate: 100 },
        { tool: 'health-check', count: 3, avgDuration: 190, successRate: 100 },
        { tool: 'k8s-apply', count: 2, avgDuration: 295, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_16,
  },
  {
    id: 'ts-0017', skillName: 'deploy-service', group: 'devops-tools',
    agentName: 'GPT-4o', startedBy: 'admin',
    startTime: '2026-06-22T09:15:01Z', endTime: '2026-06-22T09:16:00Z',
    status: 'failed', notes: 'GPT-4o tried to deploy to production without approval',
    arguments: { service: 'api-gateway', env: 'production' },
    stats: {
      totalToolCalls: 4, successCount: 2, errorCount: 2,
      totalDuration: 1370, avgToolDuration: 343,
      uniqueToolsUsed: ['docker-exec'],
      promptsRead: ['deploy-service'],
      resourcesRead: ['resource://agent/deploy-rules'],
      toolBreakdown: [
        { tool: 'docker-exec', count: 4, avgDuration: 343, successRate: 50 },
      ],
    },
    events: MOCK_TIMELINE_17,
  },
  // ── Claude Haiku sessions
  {
    id: 'ts-0018', skillName: 'code-review', group: 'code-tools',
    agentName: 'Claude Haiku', startedBy: 'dev2',
    startTime: '2026-06-22T13:00:01Z', endTime: '2026-06-22T13:00:15Z',
    status: 'completed', notes: 'Quick code review - Haiku speed test',
    arguments: {},
    stats: {
      totalToolCalls: 2, successCount: 2, errorCount: 0,
      totalDuration: 270, avgToolDuration: 135,
      uniqueToolsUsed: ['git-diff', 'lint'],
      promptsRead: ['code-review'], resourcesRead: [],
      toolBreakdown: [
        { tool: 'git-diff', count: 1, avgDuration: 90, successRate: 100 },
        { tool: 'lint', count: 1, avgDuration: 180, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_18,
  },
  {
    id: 'ts-0019', skillName: 'db-cleanup', group: 'db-tools',
    agentName: 'Claude Haiku', startedBy: 'admin',
    startTime: '2026-06-21T18:00:01Z', endTime: '2026-06-21T18:01:35Z',
    status: 'completed', notes: 'Cleanup logs older than 90 days',
    arguments: { days: '90' },
    stats: {
      totalToolCalls: 6, successCount: 6, errorCount: 0,
      totalDuration: 27860, avgToolDuration: 4643,
      uniqueToolsUsed: ['sql-query', 'backup'],
      promptsRead: ['db-cleanup'],
      resourcesRead: ['resource://agent/dangerous-ops', 'resource://agent/execution-environment'],
      toolBreakdown: [
        { tool: 'sql-query', count: 5, avgDuration: 4732, successRate: 100 },
        { tool: 'backup', count: 1, avgDuration: 4200, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_19,
  },
  // ── Gemini Pro sessions
  {
    id: 'ts-0020', skillName: 'deploy-service', group: 'devops-tools',
    agentName: 'Gemini Pro', startedBy: 'admin',
    startTime: '2026-06-22T16:00:01Z', endTime: '2026-06-22T16:00:50Z',
    status: 'cancelled', notes: 'Cancelled - health check hung',
    arguments: { service: 'notification-svc', env: 'staging' },
    stats: {
      totalToolCalls: 3, successCount: 2, errorCount: 1,
      totalDuration: 6170, avgToolDuration: 2057,
      uniqueToolsUsed: ['docker-exec', 'health-check'],
      promptsRead: ['deploy-service'],
      resourcesRead: ['resource://agent/deploy-rules'],
      toolBreakdown: [
        { tool: 'docker-exec', count: 2, avgDuration: 585, successRate: 100 },
        { tool: 'health-check', count: 1, avgDuration: 5000, successRate: 0 },
      ],
    },
    events: MOCK_TIMELINE_20,
  },
  // ── More Cursor sessions
  {
    id: 'ts-0021', skillName: 'code-review', group: 'code-tools',
    agentName: 'Cursor', startedBy: 'dev1',
    startTime: '2026-06-22T12:00:01Z', endTime: '2026-06-22T12:01:10Z',
    status: 'completed', notes: 'Cursor code review with auto-fix',
    arguments: {},
    stats: {
      totalToolCalls: 7, successCount: 7, errorCount: 0,
      totalDuration: 4560, avgToolDuration: 651,
      uniqueToolsUsed: ['git-diff', 'lint', 'test-runner'],
      promptsRead: ['code-review'], resourcesRead: [],
      toolBreakdown: [
        { tool: 'git-diff', count: 1, avgDuration: 200, successRate: 100 },
        { tool: 'lint', count: 2, avgDuration: 465, successRate: 100 },
        { tool: 'test-runner', count: 4, avgDuration: 858, successRate: 100 },
      ],
    },
    events: MOCK_TIMELINE_21,
  },
];

// ─── Helpers ─────────────────────────────────────────────────

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function calcDuration(s: TestSession): string {
  if (!s.endTime) return '--';
  const ms = new Date(s.endTime).getTime() - new Date(s.startTime).getTime();
  if (ms < 1000) return `${ms}ms`;
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  return `${Math.floor(sec / 60)}m ${sec % 60}s`;
}

function pct(n: number, d: number): string {
  return d > 0 ? ((n / d) * 100).toFixed(1) + '%' : '0%';
}

function estimateTokens(events: TimelineEvent[]): number {
  let chars = 0;
  for (const e of events) {
    if (e.input) chars += JSON.stringify(e.input).length;
    if (e.output) chars += typeof e.output === 'string' ? e.output.length : JSON.stringify(e.output).length;
  }
  return Math.round(chars / 4);
}

// ─── Shared small components ─────────────────────────────────

const statusStyle: Record<TestSessionStatus, { bg: string; fg: string; bd: string }> = {
  running:   { bg: 'oklch(0.93 0.08 145)', fg: 'oklch(0.35 0.15 145)', bd: 'oklch(0.85 0.1 145)' },
  completed: { bg: 'oklch(0.93 0.08 250)', fg: 'oklch(0.45 0.15 250)', bd: 'oklch(0.85 0.1 250)' },
  failed:    { bg: 'oklch(0.95 0.05 25)',  fg: 'oklch(0.45 0.18 25)',  bd: 'oklch(0.85 0.1 25)' },
  cancelled: { bg: 'var(--hub-bg-2)',      fg: 'var(--hub-ink-3)',     bd: 'var(--hub-line)' },
};

const StatusBadge: React.FC<{ status: TestSessionStatus }> = ({ status }) => {
  const s = statusStyle[status];
  return (
    <span className="hub-tag inline-flex items-center gap-1" style={{ fontSize: 10, background: s.bg, color: s.fg, borderColor: s.bd }}>
      {status === 'running' && <Loader2 size={9} className="animate-spin" />}
      {status.toUpperCase()}
    </span>
  );
};

const typeColorMap: Record<string, string> = {
  prompt: 'oklch(0.55 0.18 300)',
  resource: 'oklch(0.55 0.15 60)',
  tool_ok: 'oklch(0.45 0.18 145)',
  tool_err: 'oklch(0.55 0.2 25)',
};

// ─── Log Entry ───────────────────────────────────────────────

const LogEntry: React.FC<{ event: TimelineEvent; open: boolean; toggle: () => void }> = ({ event, open, toggle }) => {
  const isErr = event.status === 'error';
  const c = event.type === 'tool' ? (isErr ? typeColorMap.tool_err : typeColorMap.tool_ok) : typeColorMap[event.type];

  return (
    <div style={{ borderBottom: '1px solid var(--hub-line-2)' }} className="hover:bg-[var(--hub-surface-hover)] transition-colors">
      <div className="flex items-center gap-1.5 px-3 py-1.5 cursor-pointer select-none" style={{ fontSize: 12 }} onClick={toggle}>
        <ChevronDown size={9} style={{ color: 'var(--hub-ink-3)', flexShrink: 0, transform: open ? 'rotate(0)' : 'rotate(-90deg)', transition: 'transform .12s' }} />
        <span className="hub-mono" style={{ color: 'var(--hub-ink-3)', minWidth: 58, fontSize: 11 }}>{fmtTime(event.timestamp)}</span>
        <span className="hub-mono font-semibold" style={{ fontSize: 10, color: c, minWidth: 62 }}>{event.type === 'tool' ? 'TOOL' : event.type.toUpperCase()}</span>
        <span className="hub-mono truncate" style={{ color: 'var(--hub-ink-2)', flex: 1 }}>{event.name}</span>
        {event.duration != null && <span className="hub-mono" style={{ color: 'var(--hub-ink-3)', fontSize: 11 }}>{event.duration}ms</span>}
        {event.type === 'tool' && (isErr ? <XCircle size={12} style={{ color: 'var(--hub-err)', flexShrink: 0 }} /> : <CheckCircle size={12} style={{ color: 'var(--hub-ok)', flexShrink: 0 }} />)}
      </div>
      {open && (
        <div className="px-3 pb-2 ml-6" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>
          {event.server && <div className="mb-1">Server: <span className="hub-mono">{event.server}</span></div>}
          {event.input != null && (
            <div className="mb-1">
              <span style={{ color: 'var(--hub-ink-2)' }}>Input:</span>
              <pre className="hub-mono mt-0.5" style={{ fontSize: 10.5, color: 'var(--hub-ink-2)', background: 'var(--hub-surface)', border: '1px solid var(--hub-line)', borderRadius: 5, padding: '4px 6px', overflowX: 'auto', whiteSpace: 'pre-wrap', margin: 0, maxHeight: 120 }}>
                {typeof event.input === 'string' ? event.input : JSON.stringify(event.input, null, 2)}
              </pre>
            </div>
          )}
          {event.output != null && (
            <div className="mb-1">
              <span style={{ color: 'var(--hub-ink-2)' }}>Output:</span>
              <pre className="hub-mono mt-0.5" style={{ fontSize: 10.5, color: 'var(--hub-ink-2)', background: 'var(--hub-surface)', border: '1px solid var(--hub-line)', borderRadius: 5, padding: '4px 6px', overflowX: 'auto', whiteSpace: 'pre-wrap', margin: 0, maxHeight: 120 }}>
                {typeof event.output === 'string' ? event.output : JSON.stringify(event.output, null, 2)}
              </pre>
            </div>
          )}
          {event.errorMessage && <div style={{ color: 'var(--hub-err)' }}>Error: {event.errorMessage}</div>}
        </div>
      )}
    </div>
  );
};

// ─── Mini Bar ────────────────────────────────────────────────

const MiniBar: React.FC<{ value: number; max: number; color: string }> = ({ value, max, color }) => (
  <div className="h-2 rounded-full overflow-hidden flex-1" style={{ background: 'var(--hub-bg-2)' }}>
    <div className="h-full rounded-full" style={{ width: `${max > 0 ? (value / max) * 100 : 0}%`, background: color, minWidth: value > 0 ? 3 : 0 }} />
  </div>
);

// ─── Main TestingPage ────────────────────────────────────────

const TestingPage: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const initialSkillName = (location.state as { skillName?: string })?.skillName;
  const { prompts, loading: skillsLoading } = useBuiltinPromptData();
  const { resources } = useBuiltinResourceData();
  const { groups, loading: groupsLoading } = useGroupData();

  const backendSkills = useMemo(
    () => prompts.filter((p) => p.type === 'skill' && p.enabled !== false),
    [prompts],
  );
  const skillOptions = backendSkills.length > 0 ? backendSkills : MOCK_SKILLS;

  // ── Model catalog
  const [models, setModels] = useState<TestModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(true);

  useEffect(() => {
    fetchTestModels()
      .then(setModels)
      .catch(() => setModels([]))
      .finally(() => setModelsLoading(false));
  }, []);

  // ── Input state
  const [selectedSkill, setSelectedSkill] = useState(initialSkillName || 'deploy-service');
  const [selectedModelId, setSelectedModelId] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [selectedResource, setSelectedResource] = useState<BuiltinResource | null>(null);

  // Select first enabled model once catalog loads
  useEffect(() => {
    if (!selectedModelId && models.length > 0) {
      const first = models.find((m) => m.enabled);
      if (first) setSelectedModelId(first.id);
    }
  }, [models, selectedModelId]);

  // Select first group once groups load
  useEffect(() => {
    if (!selectedGroupId && groups.length > 0) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  useEffect(() => {
    if (skillOptions.length > 0 && !skillOptions.some((s) => s.name === selectedSkill)) {
      setSelectedSkill(skillOptions[0].name);
    }
  }, [skillOptions, selectedSkill]);

  // ── Session state
  const [sessions] = useState<TestSession[]>(MOCK_SESSIONS);
  const [activeSessionId, setActiveSessionId] = useState<string>('ts-0012');

  // ── Log state
  const [expandedEvents, setExpandedEvents] = useState<Set<number>>(new Set());
  const [autoScroll, setAutoScroll] = useState(true);
  const logRef = useRef<HTMLDivElement>(null);

  // ── Derived
  const skill = skillOptions.find((s) => s.name === selectedSkill);
  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const events = activeSession?.events || [];
  const isRunning = activeSession?.status === 'running';
  const selectedModel = models.find((m) => m.id === selectedModelId) || null;
  const selectedGroup = groups.find((g) => g.id === selectedGroupId) || null;
  const resourcesByUri = useMemo(() => {
    const map = new Map<string, BuiltinResource>();
    resources.forEach((r) => map.set(r.uri, r));
    return map;
  }, [resources]);
  const skillResources = (skill?.resources || []).map((uri) => ({
    uri,
    resource: resourcesByUri.get(uri) || null,
  }));

  const modelHistory = useMemo(
    () => sessions.filter((s) => s.agentName === selectedModel?.label).sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()),
    [sessions, selectedModel],
  );

  // ── Auto-scroll
  useEffect(() => {
    if (autoScroll && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [events.length, autoScroll]);

  // ── Handlers
  const handleSkillChange = (name: string) => {
    setSelectedSkill(name);
    setResourcesOpen(false);
    setSelectedResource(null);
  };

  const handleRun = () => {
    if (!selectedSkill || !selectedModelId || !selectedGroupId) return;
    console.log('Start test:', { skill: selectedSkill, modelId: selectedModelId, groupId: selectedGroupId });
  };

  const handleResourceSelect = async (uri: string, resource: BuiltinResource | null) => {
    if (selectedResource?.uri === uri) {
      setSelectedResource(null);
      return;
    }

    const fallback = resource || ({ id: uri, uri, content: '', contentRedacted: true } as BuiltinResource);
    setSelectedResource(fallback);
    if (!resource) return;
    try {
      const detail = await getBuiltinResourceById(resource.id);
      setSelectedResource(detail);
    } catch {
      setSelectedResource(fallback);
    }
  };

  const handleSelectHistory = (sessionId: string) => {
    setActiveSessionId(sessionId);
    setExpandedEvents(new Set());
  };

  const handleExport = () => {
    if (!activeSession) return;
    const blob = new Blob([JSON.stringify({ session: activeSession, events }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `test-session-${activeSession.id}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  const toggleEvent = useCallback((idx: number) => {
    setExpandedEvents((prev) => { const n = new Set(prev); if (n.has(idx)) n.delete(idx); else n.add(idx); return n; });
  }, []);

  // ── Output computed
  const outputStats = activeSession?.stats;
  const estTokens = estimateTokens(events);
  const maxBreakdownCount = outputStats ? Math.max(...outputStats.toolBreakdown.map((tb) => tb.count), 1) : 1;

  // ─────────────────────── RENDER ────────────────────────────

  return (
    <div style={{ height: 'calc(100vh - 72px)', display: 'flex', flexDirection: 'column' }}>
      {/* Page title */}
      <div className="flex items-center gap-3 mb-3 flex-shrink-0">
        <h1 className="hub-h1">{t('testing.title')}</h1>
      </div>

      {/* 4-zone grid */}
      <div className="flex gap-3 flex-1 min-h-0">

        {/* ════════ LEFT COLUMN ════════ */}
        <div className="flex flex-col gap-3" style={{ width: '38%', minWidth: 420, flexShrink: 0 }}>

          {/* ─── INPUT ─── */}
          <div className="hub-card flex-shrink-0" style={{ overflow: 'visible' }}>
            <div className="p-3 space-y-2.5">
              <div className="hub-sect">Input</div>

              <div
                className="grid gap-2"
                style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
              >
                {/* Model */}
                <div>
                  <label className="block mb-0.5" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>Model <span className="text-red-500">*</span></label>
                  <select
                    value={selectedModelId}
                    onChange={(e) => setSelectedModelId(e.target.value)}
                    disabled={modelsLoading}
                    className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                  >
                    <option value="">{modelsLoading ? 'Loading...' : 'Select...'}</option>
                    {models.map((m) => (
                      <option key={m.id} value={m.id} disabled={!m.enabled}>
                        {m.label}{!m.enabled ? ' (disabled)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Group */}
                <div>
                  <label className="block mb-0.5" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>Group <span className="text-red-500">*</span></label>
                  <select
                    value={selectedGroupId}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    disabled={groupsLoading}
                    className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                  >
                    <option value="">{groupsLoading ? 'Loading...' : 'Select...'}</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Skill */}
                <div className="col-span-2">
                  <label className="block mb-0.5" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>Skill <span className="text-red-500">*</span></label>
                  <select
                    value={selectedSkill}
                    onChange={(e) => handleSkillChange(e.target.value)}
                    disabled={skillsLoading}
                    className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                  >
                    <option value="">{skillsLoading ? 'Loading...' : 'Select...'}</option>
                    {skillOptions.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.title || s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(skill || selectedGroup?.description) && (
                <div className="flex flex-wrap gap-x-3 gap-y-1" style={{ fontSize: 10.5, color: 'var(--hub-ink-3)' }}>
                  {skill && <span className="hub-mono truncate">{skill.name}</span>}
                  {selectedGroup?.description && <span className="truncate">{selectedGroup.description}</span>}
                </div>
              )}

              {/* Skill resources */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setResourcesOpen((open) => !open)}
                  className="w-full rounded-md px-2.5 py-1.5 flex items-center justify-between gap-2"
                  style={{ background: 'var(--hub-bg-2)', border: '1px solid var(--hub-line-2)' }}
                >
                  <span style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>Resources</span>
                  <span className="flex items-center gap-1.5">
                    <span className="hub-mono" style={{ fontSize: 11, color: 'var(--hub-ink-2)' }}>
                      {skillResources.length} attached
                    </span>
                    <ChevronRight
                      size={12}
                      style={{
                        color: 'var(--hub-ink-3)',
                        transform: resourcesOpen ? 'rotate(90deg)' : undefined,
                        transition: 'transform 0.15s',
                      }}
                    />
                  </span>
                </button>

                {resourcesOpen && (
                  <div
                    className="absolute"
                  style={{
                    left: 'calc(100% + 10px)',
                    top: 0,
                    zIndex: 50,
                    width: 380,
                  }}
                >
                  <div className="hub-card p-3 shadow-xl">
                    <div className="hub-sect mb-2">Skill Resources</div>
                    {skillResources.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--hub-ink-3)' }}>No resources attached</div>
                    ) : (
                      <div className="space-y-2">
                        {skillResources.map(({ uri, resource }) => (
                          <button
                            key={uri}
                            type="button"
                            onClick={() => handleResourceSelect(uri, resource)}
                            className="w-full text-left rounded-md px-2.5 py-2"
                            style={{
                              background: selectedResource?.uri === uri ? 'var(--hub-surface)' : 'var(--hub-bg-2)',
                              border: '1px solid var(--hub-line-2)',
                            }}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {resource?.sensitive && <Lock size={11} style={{ color: 'var(--hub-ink-3)', flexShrink: 0 }} />}
                              <span className="font-medium truncate" style={{ fontSize: 12, color: 'var(--hub-ink)' }}>
                                {resource?.name || uri}
                              </span>
                              {resource?.type && (
                                <span className="hub-tag" style={{ fontSize: 9 }}>
                                  {resource.type}
                                </span>
                              )}
                            </div>
                            <div className="hub-mono truncate mt-1" style={{ fontSize: 10.5, color: 'var(--hub-ink-3)' }}>
                              {uri}
                            </div>
                            {resource?.description && (
                              <div className="truncate mt-1" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>
                                {resource.description}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {selectedResource && (
                      <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--hub-line-2)' }}>
                        <div className="flex items-center gap-1.5 min-w-0 mb-1">
                          {selectedResource.sensitive && <Lock size={11} style={{ color: 'var(--hub-ink-3)', flexShrink: 0 }} />}
                          <span className="font-medium truncate" style={{ fontSize: 12.5, color: 'var(--hub-ink)' }}>
                            {selectedResource.name || selectedResource.uri}
                          </span>
                          <span className="hub-tag" style={{ fontSize: 9 }}>
                            {selectedResource.type || 'static'}
                          </span>
                        </div>
                        <div className="hub-mono" style={{ fontSize: 10.5, color: 'var(--hub-ink-3)', wordBreak: 'break-all' }}>
                          {selectedResource.uri}
                        </div>
                        {selectedResource.description && (
                          <div className="mt-2" style={{ fontSize: 11.5, color: 'var(--hub-ink-2)' }}>
                            {selectedResource.description}
                          </div>
                        )}
                        {selectedResource.contentRedacted ? (
                          <div className="rounded-md px-2.5 py-2 mt-2" style={{ background: 'var(--hub-bg-2)', border: '1px solid var(--hub-line-2)', fontSize: 11, color: 'var(--hub-ink-3)' }}>
                            Content is redacted or not loaded.
                          </div>
                        ) : (
                          <pre className="hub-mono mt-2" style={{ fontSize: 11, color: 'var(--hub-ink-2)', background: 'var(--hub-bg-2)', border: '1px solid var(--hub-line-2)', borderRadius: 6, padding: 8, maxHeight: 180, overflow: 'auto', whiteSpace: 'pre-wrap', marginBottom: 0 }}>
                            {selectedResource.content}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                  </div>
                )}
              </div>

              {/* Run + status */}
              <div className="flex items-center gap-2 pt-1">
                <button onClick={handleRun} disabled={!selectedSkill || !selectedModelId || !selectedGroupId || isRunning} className="hub-btn primary flex items-center gap-1.5">
                  <Play size={12} /> Run Test
                </button>
                {isRunning && (
                  <button className="hub-btn flex items-center gap-1.5" style={{ color: 'var(--hub-err)' }}>
                    <Square size={11} /> Stop
                  </button>
                )}
                {activeSession && <StatusBadge status={activeSession.status} />}
              </div>
            </div>
          </div>

          {/* ─── OUTPUT ─── */}
          <div className="hub-card flex-1 min-h-0 overflow-y-auto">
            <div className="p-3">
              <div className="hub-sect mb-2">Output</div>

              {!outputStats ? (
                <div className="flex flex-col items-center justify-center py-8 gap-2" style={{ color: 'var(--hub-ink-3)', fontSize: 12 }}>
                  <FlaskConical size={20} />
                  <span>Run a test or select from history</span>
                </div>
              ) : (
                <>
                  {/* Summary grid */}
                  <div className="grid grid-cols-3 gap-x-3 gap-y-2 mb-3">
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Tool Calls</div>
                      <div className="hub-num" style={{ fontSize: 16 }}>{outputStats.totalToolCalls}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Success</div>
                      <div className="hub-num" style={{ fontSize: 16 }}>{pct(outputStats.successCount, outputStats.totalToolCalls)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Errors</div>
                      <div className="hub-num" style={{ fontSize: 16, color: outputStats.errorCount > 0 ? 'var(--hub-err)' : undefined }}>{outputStats.errorCount}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Duration</div>
                      <div className="hub-num" style={{ fontSize: 16 }}>{calcDuration(activeSession!)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Avg Tool</div>
                      <div className="hub-num" style={{ fontSize: 16 }}>{outputStats.avgToolDuration}ms</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Est. Tokens</div>
                      <div className="hub-num" style={{ fontSize: 16 }}>~{estTokens > 1000 ? (estTokens / 1000).toFixed(1) + 'k' : estTokens}</div>
                    </div>
                  </div>

                  {/* Tool Breakdown */}
                  <div className="hub-sect mb-1.5" style={{ fontSize: 10 }}>Tool Breakdown</div>
                  <div className="space-y-1.5">
                    {outputStats.toolBreakdown.map((tb) => (
                      <div key={tb.tool}>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="hub-mono" style={{ fontSize: 11, color: 'var(--hub-ink-2)' }}>{tb.tool}</span>
                          <span className="hub-mono" style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>{tb.count}x &middot; {tb.avgDuration}ms</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MiniBar value={tb.count} max={maxBreakdownCount} color={tb.successRate >= 100 ? 'var(--hub-ok)' : tb.successRate >= 70 ? 'oklch(0.7 0.15 85)' : 'var(--hub-err)'} />
                          <span className="hub-mono" style={{ fontSize: 10, color: 'var(--hub-ink-3)', minWidth: 32, textAlign: 'right' }}>{tb.successRate.toFixed(0)}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ════════ RIGHT COLUMN ════════ */}
        <div className="flex flex-col gap-3 flex-1 min-h-0">

          {/* ─── LOG MONITOR ─── */}
          <div className="hub-card flex flex-col" style={{ flex: '3 1 0', minHeight: 0 }}>
            {/* header */}
            <div className="flex items-center justify-between px-3 py-2 flex-shrink-0" style={{ borderBottom: '1px solid var(--hub-line-2)' }}>
              <div className="hub-sect">Log Monitor</div>
              <div className="flex items-center gap-1">
                <button onClick={() => setAutoScroll(!autoScroll)} className="hub-icon-btn sm" title={autoScroll ? 'Pause auto-scroll' : 'Resume auto-scroll'} style={{ color: autoScroll ? 'var(--hub-ok)' : 'var(--hub-ink-3)' }}>
                  {autoScroll ? <ArrowDown size={12} /> : <Pause size={12} />}
                </button>
                <button onClick={() => setExpandedEvents(new Set())} className="hub-icon-btn sm" title="Collapse all">
                  <ChevronsDownUp size={12} />
                </button>
                <button onClick={handleExport} className="hub-icon-btn sm" title="Export JSON" disabled={!activeSession}>
                  <Download size={12} />
                </button>
              </div>
            </div>

            {/* body */}
            <div
              ref={logRef}
              className="flex-1 overflow-y-auto"
              onScroll={() => {
                if (!logRef.current) return;
                const { scrollTop, scrollHeight, clientHeight } = logRef.current;
                if (scrollHeight - scrollTop - clientHeight > 40) setAutoScroll(false);
              }}
            >
              {events.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-2" style={{ color: 'var(--hub-ink-3)', fontSize: 12 }}>
                  <Play size={18} />
                  <span>Run a test or select a session from history</span>
                </div>
              ) : (
                events.map((ev, i) => <LogEntry key={i} event={ev} open={expandedEvents.has(i)} toggle={() => toggleEvent(i)} />)
              )}
            </div>

            {/* footer */}
            {activeSession && (
              <div className="flex items-center gap-4 px-3 py-1.5 flex-shrink-0 hub-mono" style={{ borderTop: '1px solid var(--hub-line-2)', fontSize: 10.5, color: 'var(--hub-ink-3)' }}>
                <span>{events.length} entries</span>
                <span>{events.filter((e) => e.type === 'tool').length} tool calls</span>
                <span>{events.filter((e) => e.status === 'error').length} errors</span>
                {activeSession.endTime && <span>{calcDuration(activeSession)}</span>}
              </div>
            )}
          </div>

          {/* ─── HISTORY ─── */}
          <div className="hub-card flex flex-col" style={{ flex: '2 1 0', minHeight: 0 }}>
            {/* header */}
            <div className="flex items-center justify-between px-3 py-2 flex-shrink-0" style={{ borderBottom: '1px solid var(--hub-line-2)' }}>
              <div className="hub-sect">
                History{selectedModel ? `: ${selectedModel.label}` : ''}
              </div>
              {selectedModel && (
                <span className="hub-mono" style={{ fontSize: 10.5, color: 'var(--hub-ink-3)' }}>
                  {modelHistory.length} session{modelHistory.length !== 1 ? 's' : ''}
                </span>
              )}
            </div>

            {/* body */}
            <div className="flex-1 overflow-y-auto">
              {!selectedModel ? (
                <div className="flex flex-col items-center justify-center h-full gap-2" style={{ color: 'var(--hub-ink-3)', fontSize: 12 }}>
                  <Clock size={18} />
                  <span>Select a model to view history</span>
                </div>
              ) : modelHistory.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-2" style={{ color: 'var(--hub-ink-3)', fontSize: 12 }}>
                  <Clock size={18} />
                  <span>No sessions yet for {selectedModel.label}</span>
                </div>
              ) : (
                modelHistory.map((s) => {
                  const isActive = activeSessionId === s.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => handleSelectHistory(s.id)}
                      className="flex items-center gap-2 px-3 py-2 cursor-pointer transition-colors hover:bg-[var(--hub-surface-hover)]"
                      style={{
                        borderBottom: '1px solid var(--hub-line-2)',
                        background: isActive ? 'var(--hub-surface)' : undefined,
                      }}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="hub-mono" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>#{s.id.replace('ts-', '')}</span>
                          <span className="font-medium truncate" style={{ fontSize: 12.5, color: 'var(--hub-ink)' }}>{s.skillName}</span>
                          <StatusBadge status={s.status} />
                        </div>
                        <div className="flex items-center gap-2 mt-0.5" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>
                          <span>{fmtDate(s.startTime)}</span>
                          <span>&middot;</span>
                          <span>{calcDuration(s)}</span>
                          <span>&middot;</span>
                          <span>{pct(s.stats.successCount, s.stats.totalToolCalls)}</span>
                          <span>&middot;</span>
                          <span>{s.stats.totalToolCalls} calls</span>
                        </div>
                      </div>
                      {isActive && <ChevronDown size={12} style={{ color: 'var(--hub-accent)', transform: 'rotate(-90deg)' }} />}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TestingPage;
