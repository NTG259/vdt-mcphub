import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { TestSession, TestSessionStatus, BuiltinPrompt, BuiltinResource, TestModelOption } from '@/types';
import { fetchTestModels, createTestSession, getTestSession, listTestSessions, cancelTestSession, getSandboxPoolStatus, SandboxPoolStatus } from '@/services/testingService';
import { getBuiltinResourceById } from '@/services/builtinResourceService';
import { useBuiltinPromptData } from '@/hooks/useBuiltinPromptData';
import { useBuiltinResourceData } from '@/hooks/useBuiltinResourceData';
import { useGroupData } from '@/hooks/useGroupData';
import {
  Play,
  Square,
  ChevronDown,
  ChevronRight,
  Loader2,
  Download,
  ChevronsDownUp,
  ArrowDown,
  Pause,
  Clock,
  FlaskConical,
  Lock,
  RefreshCw,
  Server,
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

// ─── Helpers ─────────────────────────────────────────────────

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function calcDuration(s: TestSession): string {
  const end = s.finishedAt;
  const start = s.startedAt || s.createdAt;
  if (!end) return '--';
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (ms < 1000) return `${ms}ms`;
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  return `${Math.floor(sec / 60)}m ${sec % 60}s`;
}

function estimateTokens(logs: string): number {
  return Math.round(logs.length / 4);
}

// ─── Shared small components ─────────────────────────────────

const statusStyle: Record<TestSessionStatus, { bg: string; fg: string; bd: string }> = {
  queued:    { bg: 'var(--hub-bg-2)',       fg: 'var(--hub-ink-3)',      bd: 'var(--hub-line)' },
  running:   { bg: 'oklch(0.93 0.08 250)', fg: 'oklch(0.42 0.16 250)', bd: 'oklch(0.82 0.11 250)' },
  passed:    { bg: 'oklch(0.93 0.08 145)', fg: 'oklch(0.35 0.15 145)', bd: 'oklch(0.85 0.1 145)' },
  failed:    { bg: 'oklch(0.95 0.05 25)',  fg: 'oklch(0.45 0.18 25)',  bd: 'oklch(0.85 0.1 25)' },
  error:     { bg: 'oklch(0.95 0.05 25)',  fg: 'oklch(0.45 0.18 25)',  bd: 'oklch(0.85 0.1 25)' },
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

function logLineColor(line: string): string {
  if (line.startsWith('[error]') || line.startsWith('[failed]')) return 'var(--hub-err)';
  if (line.startsWith('[tool] error')) return 'oklch(0.55 0.2 25)';
  if (line.startsWith('[tool] ok')) return 'oklch(0.45 0.18 145)';
  if (line.startsWith('[sandbox]')) return 'oklch(0.55 0.15 60)';
  if (line.startsWith('[model]')) return 'oklch(0.55 0.18 300)';
  if (line.startsWith('[resource]')) return 'oklch(0.55 0.15 60)';
  if (line.startsWith('[cancelled]')) return 'var(--hub-ink-3)';
  return 'var(--hub-ink-2)';
}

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

  // ── Sandbox pool status
  const [sandboxPool, setSandboxPool] = useState<SandboxPoolStatus | null>(null);
  const [sandboxRefreshing, setSandboxRefreshing] = useState(false);

  const refreshSandboxPool = () => {
    setSandboxRefreshing(true);
    getSandboxPoolStatus()
      .then(setSandboxPool)
      .catch(() => setSandboxPool(null))
      .finally(() => setSandboxRefreshing(false));
  };

  useEffect(() => { refreshSandboxPool(); }, []);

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
  const [sessions, setSessions] = useState<TestSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Load session history on mount
  useEffect(() => {
    listTestSessions().then(setSessions).catch(() => {});
  }, []);

  // Stop polling when unmounting
  useEffect(() => () => { if (pollingRef.current) clearInterval(pollingRef.current); }, []);

  // ── Log state
  const [autoScroll, setAutoScroll] = useState(true);
  const logRef = useRef<HTMLDivElement>(null);

  // ── Derived
  const skill = skillOptions.find((s) => s.name === selectedSkill);
  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const logLines = (activeSession?.logs ?? '').split('\n').filter(Boolean);
  const isRunning = activeSession?.status === 'queued' || activeSession?.status === 'running';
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
    () => sessions.filter((s) => s.modelId === selectedModelId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [sessions, selectedModelId],
  );

  // ── Auto-scroll
  useEffect(() => {
    if (autoScroll && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logLines.length, autoScroll]);

  // ── Handlers
  const handleSkillChange = (name: string) => {
    setSelectedSkill(name);
    setResourcesOpen(false);
    setSelectedResource(null);
  };

  const handleRun = async () => {
    if (!selectedSkill || !selectedModelId || !selectedGroupId) return;
    try {
      const session = await createTestSession({ modelId: selectedModelId, skillName: selectedSkill, groupId: selectedGroupId });
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
      // Poll while queued or running
      if (pollingRef.current) clearInterval(pollingRef.current);
      pollingRef.current = setInterval(async () => {
        try {
          const updated = await getTestSession(session.id);
          setSessions((prev) => prev.map((s) => s.id === updated.id ? updated : s));
          if (updated.status !== 'queued' && updated.status !== 'running') {
            clearInterval(pollingRef.current!);
            pollingRef.current = null;
          }
        } catch { /* network hiccup; keep polling */ }
      }, 2000);
    } catch (err) {
      console.error('Failed to start test session:', err);
    }
  };

  const handleCancel = async () => {
    if (!activeSessionId) return;
    try {
      const updated = await cancelTestSession(activeSessionId);
      setSessions((prev) => prev.map((s) => s.id === updated.id ? updated : s));
      if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null; }
    } catch (err) {
      console.error('Failed to cancel session:', err);
    }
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
  };

  const handleExport = () => {
    if (!activeSession) return;
    const blob = new Blob([JSON.stringify({ session: activeSession }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `test-session-${activeSession.id}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  // ── Output computed
  const hasOutput = !!activeSession && activeSession.status !== 'queued';
  const estTokens = activeSession?.logs ? estimateTokens(activeSession.logs) : 0;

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

              {/* Sandbox pool status */}
              <div className="rounded-md px-2.5 py-2" style={{ background: 'var(--hub-bg-2)', border: '1px solid var(--hub-line-2)' }}>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>
                    <Server size={11} />
                    <span>Sandbox Pool</span>
                    {sandboxPool !== null && (
                      <span className="hub-mono" style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>
                        {sandboxPool.total} total
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={refreshSandboxPool}
                    className="hub-icon-btn sm"
                    title="Refresh"
                  >
                    <RefreshCw size={10} className={sandboxRefreshing ? 'animate-spin' : ''} />
                  </button>
                </div>
                {sandboxPool === null ? (
                  <div style={{ fontSize: 10.5, color: 'var(--hub-ink-3)' }}>
                    {sandboxRefreshing ? 'Loading…' : 'Unavailable'}
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    {[
                      { key: 'available', label: 'Available', color: 'oklch(0.55 0.18 145)' },
                      { key: 'leased',    label: 'Leased',    color: 'oklch(0.55 0.18 250)' },
                      { key: 'resetting', label: 'Resetting', color: 'oklch(0.6 0.18 60)'  },
                      { key: 'broken',    label: 'Broken',    color: 'var(--hub-err)'       },
                    ].map(({ key, label, color }) => {
                      const count = sandboxPool[key as keyof SandboxPoolStatus] as number;
                      return (
                        <div key={key} className="flex items-center gap-1">
                          <span style={{ width: 7, height: 7, borderRadius: '50%', background: count > 0 ? color : 'var(--hub-line)', display: 'inline-block', flexShrink: 0 }} />
                          <span className="hub-num" style={{ fontSize: 13, color: count > 0 ? color : 'var(--hub-ink-3)' }}>{count}</span>
                          <span style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>{label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Run + status */}
              <div className="flex items-center gap-2 pt-1">
                <button onClick={handleRun} disabled={!selectedSkill || !selectedModelId || !selectedGroupId || isRunning} className="hub-btn primary flex items-center gap-1.5">
                  <Play size={12} /> Run Test
                </button>
                {isRunning && (
                  <button onClick={handleCancel} className="hub-btn flex items-center gap-1.5" style={{ color: 'var(--hub-err)' }}>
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

              {!hasOutput ? (
                <div className="flex flex-col items-center justify-center py-8 gap-2" style={{ color: 'var(--hub-ink-3)', fontSize: 12 }}>
                  <FlaskConical size={20} />
                  <span>Run a test or select from history</span>
                </div>
              ) : (
                <>
                  {/* Summary grid */}
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 mb-3">
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Status</div>
                      <div className="mt-0.5"><StatusBadge status={activeSession!.status} /></div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Duration</div>
                      <div className="hub-num" style={{ fontSize: 16 }}>{calcDuration(activeSession!)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Est. Tokens</div>
                      <div className="hub-num" style={{ fontSize: 16 }}>~{estTokens > 1000 ? (estTokens / 1000).toFixed(1) + 'k' : estTokens}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--hub-ink-3)' }}>Log Lines</div>
                      <div className="hub-num" style={{ fontSize: 16 }}>{logLines.length}</div>
                    </div>
                  </div>

                  {activeSession!.result && (
                    <>
                      <div className="hub-sect mb-1.5" style={{ fontSize: 10 }}>Result</div>
                      <pre className="hub-mono" style={{ fontSize: 10.5, color: 'var(--hub-ink-2)', background: 'var(--hub-surface)', border: '1px solid var(--hub-line)', borderRadius: 5, padding: '6px 8px', overflowX: 'auto', whiteSpace: 'pre-wrap', margin: 0, maxHeight: 160 }}>
                        {activeSession!.result}
                      </pre>
                    </>
                  )}

                  {activeSession!.errorMessage && (
                    <div className="mt-2" style={{ fontSize: 11, color: 'var(--hub-err)' }}>
                      Error: {activeSession!.errorMessage}
                    </div>
                  )}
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
                <button onClick={() => logRef.current && (logRef.current.scrollTop = 0)} className="hub-icon-btn sm" title="Scroll to top">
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
              {logLines.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-2" style={{ color: 'var(--hub-ink-3)', fontSize: 12 }}>
                  <Play size={18} />
                  <span>Run a test or select a session from history</span>
                </div>
              ) : (
                <div className="p-2 space-y-0.5">
                  {logLines.map((line, i) => (
                    <div key={i} className="hub-mono px-1" style={{ fontSize: 11, color: logLineColor(line), whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                      {line}
                    </div>
                  ))}
                  {isRunning && (
                    <div className="flex items-center gap-1 px-1 pt-1" style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}>
                      <Loader2 size={10} className="animate-spin" /> running…
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* footer */}
            {activeSession && (
              <div className="flex items-center gap-4 px-3 py-1.5 flex-shrink-0 hub-mono" style={{ borderTop: '1px solid var(--hub-line-2)', fontSize: 10.5, color: 'var(--hub-ink-3)' }}>
                <span>{logLines.length} lines</span>
                <span>{logLines.filter((l) => l.startsWith('[tool]')).length} tool calls</span>
                <span style={{ color: logLines.some((l) => l.startsWith('[error]')) ? 'var(--hub-err)' : undefined }}>
                  {logLines.filter((l) => l.startsWith('[error]') || l.startsWith('[tool] error')).length} errors
                </span>
                {activeSession.finishedAt && <span>{calcDuration(activeSession)}</span>}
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
                          <span>{fmtDate(s.startedAt ?? s.createdAt)}</span>
                          <span>&middot;</span>
                          <span>{calcDuration(s)}</span>
                          <span>&middot;</span>
                          <span className="hub-mono">{s.groupId}</span>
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
