import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BuiltinPrompt, BuiltinResource, ExpectedOutputCriterion, PromptArgument } from '@/types';
import { useBuiltinPromptData } from '@/hooks/useBuiltinPromptData';
import { useBuiltinResourceData } from '@/hooks/useBuiltinResourceData';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getBasePath } from '@/utils/runtime';
import {
  Edit,
  Trash,
  Plus,
  Wand2,
  X,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Search,
  Maximize2,
  Minimize2,
  Braces,
  FormInput,
  Download,
  Link2,
} from 'lucide-react';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { StatusDot } from '@/components/ui/StatusDot';
import { canManageBuiltinContent } from '@/utils/builtinContentPermissions';
import {
  getBuiltinContentVisibilityDisplay,
  getBuiltinContentVisibilityOptions,
  normalizeBuiltinContentVisibility,
} from '@/utils/builtinVisibility';

async function copyToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fall through to fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = value;
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function getSkillLink(skill: BuiltinPrompt): string {
  return `${window.location.origin}${getBasePath()}/skills/${skill.name}`;
}

function buildSkillMarkdown(skill: BuiltinPrompt, resourcesByUri: Map<string, BuiltinResource>): string {
  const lines: string[] = [];
  lines.push(`# ${skill.title || skill.name}`);
  lines.push('');
  if (skill.description) {
    lines.push(skill.description);
    lines.push('');
  }
  lines.push(`- **Name:** \`${skill.name}\``);
  if (skill.tags && skill.tags.length > 0) {
    lines.push(`- **Tags:** ${skill.tags.join(', ')}`);
  }
  lines.push('');

  if (skill.arguments && skill.arguments.length > 0) {
    lines.push('## Arguments');
    lines.push('');
    for (const arg of skill.arguments) {
      const required = arg.required ? ' (required)' : '';
      const description = arg.description ? ` — ${arg.description}` : '';
      lines.push(`- \`${arg.name}\`${required}${description}`);
    }
    lines.push('');
  }

  lines.push('## Instructions');
  lines.push('');
  lines.push(skill.template);
  lines.push('');

  if (skill.resources && skill.resources.length > 0) {
    lines.push('## Attached resources');
    lines.push('');
    for (const uri of skill.resources) {
      const resource = resourcesByUri.get(uri);
      lines.push(`- ${resource?.name || uri} (\`${uri}\`)`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// Shown in the JSON editor when the user opens it before filling in anything —
// documents every field the form supports in one place.
const SAMPLE_SKILL_JSON = `{
  "title": "My Skill Title",
  "name": "my-skill-slug",
  "description": "Short description of what this skill does",
  "template": "Step-by-step instructions for the agent. Use {{argName}} for parameters filled in at invocation time.",
  "arguments": [
    {
      "name": "argName",
      "title": "Argument Title",
      "description": "What this argument is for",
      "required": true
    }
  ],
  "expectedOutput": [
    {
      "name": "Criterion name",
      "description": "Optional longer explanation of what this criterion checks",
      "expectedValue": "What a passing run's output/process should contain or satisfy",
      "required": true
    }
  ],
  "resources": [],
  "tags": ["tag1", "tag2"],
  "enabled": true,
  "visibility": "private"
}`;

interface SkillFormDialogProps {
  prompt?: BuiltinPrompt | null;
  resources: BuiltinResource[];
  onSave: (data: Omit<BuiltinPrompt, 'id'>) => Promise<{ success: boolean; message?: string }>;
  onCancel: () => void;
}

const SkillFormDialog: React.FC<SkillFormDialogProps> = ({
  prompt,
  resources,
  onSave,
  onCancel,
}) => {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEditing = !!prompt;

  const [title, setTitle] = useState(prompt?.title || '');
  const [name, setName] = useState(prompt?.name || '');
  const [nameManuallyEdited, setNameManuallyEdited] = useState(isEditing);
  const [description, setDescription] = useState(prompt?.description || '');
  const [template, setTemplate] = useState(prompt?.template || '');
  const [criteria, setCriteria] = useState<ExpectedOutputCriterion[]>(prompt?.expectedOutput || []);
  const [enabled, setEnabled] = useState(isEditing ? prompt?.enabled !== false : false);
  const [args, setArgs] = useState<PromptArgument[]>(prompt?.arguments || []);
  const [selectedResources, setSelectedResources] = useState<string[]>(prompt?.resources || []);
  const [tags, setTags] = useState<string[]>(prompt?.tags || []);
  const [visibility, setVisibility] = useState(normalizeBuiltinContentVisibility(prompt?.visibility));
  const [newTag, setNewTag] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [instructionsExpanded, setInstructionsExpanded] = useState(false);
  const [mode, setMode] = useState<'form' | 'json'>('form');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const handleTitleChange = (value: string) => {
    setTitle(value);
    if (!nameManuallyEdited && !isEditing) {
      setName(slugify(value));
    }
  };

  const handleAddArg = () => {
    setArgs([...args, { name: '', description: '', required: false }]);
  };

  const handleRemoveArg = (index: number) => {
    setArgs(args.filter((_, i) => i !== index));
  };

  const handleArgChange = (index: number, field: keyof PromptArgument, value: string | boolean) => {
    setArgs(args.map((a, i) => (i === index ? { ...a, [field]: value } : a)));
  };

  const handleAddCriterion = () => {
    setCriteria([...criteria, { name: '', description: '', expectedValue: '', required: false }]);
  };

  const handleRemoveCriterion = (index: number) => {
    setCriteria(criteria.filter((_, i) => i !== index));
  };

  const handleCriterionChange = (
    index: number,
    field: keyof ExpectedOutputCriterion,
    value: string | boolean,
  ) => {
    setCriteria(criteria.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  };

  const handleAddTag = () => {
    const tag = newTag.trim().toLowerCase();
    if (tag && !tags.includes(tag)) {
      setTags([...tags, tag]);
      setNewTag('');
    }
  };

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  const handleToggleResource = (uri: string) => {
    setSelectedResources((prev) =>
      prev.includes(uri) ? prev.filter((r) => r !== uri) : [...prev, uri],
    );
  };

  const handleSwitchToJson = () => {
    const hasContent = title.trim() || name.trim() || template.trim();
    setJsonText(
      hasContent
        ? JSON.stringify(
            {
              title,
              name,
              description,
              template,
              arguments: args,
              expectedOutput: criteria,
              resources: selectedResources,
              tags,
              enabled,
              visibility,
            },
            null,
            2,
          )
        : SAMPLE_SKILL_JSON,
    );
    setJsonError(null);
    setMode('json');
  };

  const handleApplyJson = () => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonText);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON');
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      setJsonError('JSON must be an object with skill fields');
      return;
    }
    if (parsed.title !== undefined && typeof parsed.title !== 'string') {
      setJsonError('"title" must be a string');
      return;
    }
    if (parsed.name !== undefined && typeof parsed.name !== 'string') {
      setJsonError('"name" must be a string');
      return;
    }
    if (parsed.template !== undefined && typeof parsed.template !== 'string') {
      setJsonError('"template" must be a string');
      return;
    }
    if (parsed.arguments !== undefined && !Array.isArray(parsed.arguments)) {
      setJsonError('"arguments" must be an array');
      return;
    }
    if (parsed.expectedOutput !== undefined && !Array.isArray(parsed.expectedOutput)) {
      setJsonError('"expectedOutput" must be an array');
      return;
    }
    if (parsed.resources !== undefined && !Array.isArray(parsed.resources)) {
      setJsonError('"resources" must be an array');
      return;
    }
    if (parsed.tags !== undefined && !Array.isArray(parsed.tags)) {
      setJsonError('"tags" must be an array');
      return;
    }

    if (typeof parsed.title === 'string') setTitle(parsed.title);
    if (typeof parsed.name === 'string') {
      setName(parsed.name);
      setNameManuallyEdited(true);
    }
    if (typeof parsed.description === 'string') setDescription(parsed.description);
    if (typeof parsed.template === 'string') setTemplate(parsed.template);
    if (Array.isArray(parsed.arguments)) {
      setArgs(
        parsed.arguments.map((a) => ({
          name: typeof a?.name === 'string' ? a.name : '',
          title: typeof a?.title === 'string' ? a.title : undefined,
          description: typeof a?.description === 'string' ? a.description : undefined,
          required: typeof a?.required === 'boolean' ? a.required : undefined,
        })),
      );
    }
    if (Array.isArray(parsed.expectedOutput)) {
      setCriteria(
        parsed.expectedOutput.map((c) => ({
          name: typeof c?.name === 'string' ? c.name : '',
          description: typeof c?.description === 'string' ? c.description : undefined,
          expectedValue: typeof c?.expectedValue === 'string' ? c.expectedValue : '',
          required: typeof c?.required === 'boolean' ? c.required : false,
        })),
      );
    }
    if (Array.isArray(parsed.resources)) {
      setSelectedResources(parsed.resources.filter((r): r is string => typeof r === 'string'));
    }
    if (Array.isArray(parsed.tags)) {
      setTags(
        parsed.tags
          .filter((tg): tg is string => typeof tg === 'string')
          .map((tg) => tg.trim().toLowerCase())
          .filter(Boolean),
      );
    }
    if (typeof parsed.enabled === 'boolean') setEnabled(parsed.enabled);
    if (parsed.visibility === 'private' || parsed.visibility === 'public') setVisibility(parsed.visibility);

    setJsonError(null);
    setMode('form');
  };

  const warnings = useMemo(() => {
    const msgs: string[] = [];
    const placeholders = new Set<string>();
    let match;
    const re = /\{\{(\w+)\}\}/g;
    while ((match = re.exec(template)) !== null) {
      placeholders.add(match[1]);
    }
    const argNames = new Set(args.map((a) => a.name.trim()).filter(Boolean));
    for (const ph of placeholders) {
      if (!argNames.has(ph)) {
        msgs.push(t('skills.warningPlaceholderNoArg', { name: ph }));
      }
    }
    for (const an of argNames) {
      if (!placeholders.has(an)) {
        msgs.push(t('skills.warningArgUnused', { name: an }));
      }
    }
    const seenNames = new Set<string>();
    for (const a of args) {
      const n = a.name.trim();
      if (n && seenNames.has(n)) {
        msgs.push(t('skills.warningArgDuplicate', { name: n }));
      }
      if (n) seenNames.add(n);
    }
    return msgs;
  }, [template, args, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError(t('skills.titleRequired'));
      return;
    }
    if (!name.trim()) {
      setError(t('skills.nameRequired'));
      return;
    }
    if (!template.trim()) {
      setError(t('skills.instructionsRequired'));
      return;
    }

    const trimmedArgs = args
      .map((a) => ({ ...a, name: a.name.trim() }))
      .filter((a) => a.name);
    const argNameSet = new Set<string>();
    for (const a of trimmedArgs) {
      if (argNameSet.has(a.name)) {
        setError(t('skills.warningArgDuplicate', { name: a.name }));
        return;
      }
      argNameSet.add(a.name);
    }

    const trimmedCriteria = criteria
      .map((c) => ({ ...c, name: c.name.trim(), expectedValue: c.expectedValue.trim() }))
      .filter((c) => c.name || c.expectedValue);
    const criterionNameSet = new Set<string>();
    for (const c of trimmedCriteria) {
      if (!c.name || !c.expectedValue) {
        setError(t('skills.expectedOutputIncomplete'));
        return;
      }
      if (criterionNameSet.has(c.name)) {
        setError(t('skills.expectedOutputDuplicate', { name: c.name }));
        return;
      }
      criterionNameSet.add(c.name);
    }

    setIsSubmitting(true);
    try {
      const data: Omit<BuiltinPrompt, 'id'> = {
        type: 'skill',
        name: name.trim(),
        title: title.trim(),
        description: description.trim() || (isEditing ? null as any : undefined),
        template,
        expectedOutput: trimmedCriteria.length > 0 ? trimmedCriteria : (isEditing ? [] : undefined),
        arguments: trimmedArgs.length > 0 ? trimmedArgs : (isEditing ? [] : undefined),
        enabled,
        resources: selectedResources.length > 0 ? selectedResources : (isEditing ? [] : undefined),
        tags: tags.length > 0 ? tags : (isEditing ? [] : undefined),
        visibility,
      };
      const result = await onSave(data);
      if (!result.success) {
        setError(result.message || t('skills.saveError'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('skills.saveError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const enabledResources = resources.filter((r) => r.enabled !== false);

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div
        className={`bg-white dark:bg-gray-800 p-8 rounded-xl shadow-2xl w-full mx-4 border border-gray-100 dark:border-gray-700 max-h-[90vh] overflow-y-auto transition-all duration-200 ${instructionsExpanded ? 'max-w-5xl' : 'max-w-3xl'}`}
      >
        <form onSubmit={handleSubmit}>
          <div className="flex items-center justify-between gap-3 mb-6">
            <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
              {isEditing ? t('skills.edit') : t('skills.addNew')}
            </h2>
            <div className="flex items-center gap-1 rounded-lg border border-gray-300 dark:border-gray-600 p-0.5">
              <button
                type="button"
                onClick={() => setMode('form')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  mode === 'form'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
                disabled={isSubmitting}
              >
                <FormInput size={12} />
                {t('skills.formMode')}
              </button>
              <button
                type="button"
                onClick={handleSwitchToJson}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  mode === 'json'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
                disabled={isSubmitting}
              >
                <Braces size={12} />
                {t('skills.jsonMode')}
              </button>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 mb-6 rounded-md">
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}

          {mode === 'json' ? (
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">{t('skills.jsonHint')}</p>
              <textarea
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                rows={20}
                spellCheck={false}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-mono text-xs transition-all duration-200 resize-y min-h-[50vh]"
                disabled={isSubmitting}
              />
              {jsonError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">{jsonError}</p>
              )}
              <div className="flex justify-end gap-2 mt-4">
                <button type="button" onClick={onCancel} className="hub-btn" disabled={isSubmitting}>
                  {t('common.cancel')}
                </button>
                <button type="button" onClick={handleApplyJson} className="hub-btn primary" disabled={isSubmitting}>
                  {t('skills.applyJson')}
                </button>
              </div>
            </div>
          ) : (
          <>
          <div className="space-y-5">
            {/* Title */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('skills.title')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder={t('skills.titlePlaceholder')}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 transition-all duration-200"
                required
                disabled={isSubmitting}
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('skills.description')}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('skills.descriptionPlaceholder')}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 transition-all duration-200"
                disabled={isSubmitting}
              />
            </div>

            {/* Instructions (template) */}
            <div>
              <div className="flex items-center justify-between gap-3 mb-1">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t('skills.instructions')} <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setInstructionsExpanded((value) => !value)}
                  className="hub-btn sm flex items-center gap-1.5"
                  title={
                    instructionsExpanded
                      ? t('skills.collapseInstructions')
                      : t('skills.expandInstructions')
                  }
                  aria-label={
                    instructionsExpanded
                      ? t('skills.collapseInstructions')
                      : t('skills.expandInstructions')
                  }
                >
                  {instructionsExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  {instructionsExpanded ? t('skills.collapseInstructions') : t('skills.expandInstructions')}
                </button>
              </div>
              <textarea
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                placeholder={t('skills.instructionsPlaceholder')}
                rows={instructionsExpanded ? 18 : 6}
                className={`w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-mono text-sm transition-all duration-200 resize-y ${instructionsExpanded ? 'min-h-[50vh]' : 'min-h-36'}`}
                required
                disabled={isSubmitting}
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {t('skills.instructionsHint')}
              </p>
            </div>

            {/* Expected output (self-scoring criteria) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t('skills.expectedOutput')}
                </label>
                <button
                  type="button"
                  onClick={handleAddCriterion}
                  className="text-blue-600 hover:text-blue-800 text-sm flex items-center"
                  disabled={isSubmitting}
                >
                  <Plus size={14} className="mr-1" />
                  {t('skills.addCriterion')}
                </button>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                {t('skills.expectedOutputHint')}
              </p>
              {criteria.map((c, index) => (
                <div
                  key={index}
                  className="p-3 mb-2 rounded-lg border border-gray-200 dark:border-gray-600 space-y-2"
                  style={{ background: 'var(--hub-bg-2)' }}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="text"
                      value={c.name}
                      onChange={(e) => handleCriterionChange(index, 'name', e.target.value)}
                      placeholder={t('skills.criterionName')}
                      className="flex-1 px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      disabled={isSubmitting}
                    />
                    <label className="flex items-center text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={c.required}
                        onChange={(e) => handleCriterionChange(index, 'required', e.target.checked)}
                        className="mr-1"
                        disabled={isSubmitting}
                      />
                      {t('skills.criterionRequired')}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveCriterion(index)}
                      className="text-red-500 hover:text-red-700 p-1"
                      disabled={isSubmitting}
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={c.description || ''}
                    onChange={(e) => handleCriterionChange(index, 'description', e.target.value)}
                    placeholder={t('skills.criterionDescription')}
                    className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    disabled={isSubmitting}
                  />
                  <input
                    type="text"
                    value={c.expectedValue}
                    onChange={(e) => handleCriterionChange(index, 'expectedValue', e.target.value)}
                    placeholder={t('skills.criterionExpectedValue')}
                    className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    disabled={isSubmitting}
                  />
                </div>
              ))}
            </div>

            {/* Resources */}
            {enabledResources.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  {t('skills.resources')}
                </label>
                <div className="space-y-1.5">
                  {enabledResources.map((r) => (
                    <label
                      key={r.id}
                      className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedResources.includes(r.uri)}
                        onChange={() => handleToggleResource(r.uri)}
                        disabled={isSubmitting}
                        className="text-blue-600"
                      />
                      <span>{r.name || r.uri}</span>
                      {r.name && (
                        <span className="hub-mono text-xs" style={{ color: 'var(--hub-ink-3)' }}>
                          {r.uri}
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Tags */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('skills.tags')}
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {tags.map((tag) => (
                  <span key={tag} className="hub-tag accent flex items-center gap-1" style={{ fontSize: 11 }}>
                    {tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="hover:opacity-70"
                      disabled={isSubmitting}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder={t('skills.tagPlaceholder')}
                  className="flex-1 px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  onClick={handleAddTag}
                  className="hub-btn sm"
                  disabled={isSubmitting || !newTag.trim()}
                >
                  {t('skills.addTag')}
                </button>
              </div>
            </div>

            {/* Arguments (Input Contract) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t('skills.inputContract')}
                </label>
                <button
                  type="button"
                  onClick={handleAddArg}
                  className="text-blue-600 hover:text-blue-800 text-sm flex items-center"
                  disabled={isSubmitting}
                >
                  <Plus size={14} className="mr-1" />
                  {t('skills.addArgument')}
                </button>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                {t('skills.inputContractHint')}
              </p>
              {args.map((arg, index) => (
                <div key={index} className="flex items-start gap-2 mb-2">
                  <input
                    type="text"
                    value={arg.name}
                    onChange={(e) => handleArgChange(index, 'name', e.target.value)}
                    placeholder={t('skills.argName')}
                    className="flex-1 px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    disabled={isSubmitting}
                  />
                  <input
                    type="text"
                    value={arg.description || ''}
                    onChange={(e) => handleArgChange(index, 'description', e.target.value)}
                    placeholder={t('skills.argDescription')}
                    className="flex-1 px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    disabled={isSubmitting}
                  />
                  <label className="flex items-center text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={arg.required || false}
                      onChange={(e) => handleArgChange(index, 'required', e.target.checked)}
                      className="mr-1"
                      disabled={isSubmitting}
                    />
                    {t('skills.argRequired')}
                  </label>
                  <button
                    type="button"
                    onClick={() => handleRemoveArg(index)}
                    className="text-red-500 hover:text-red-700 p-1"
                    disabled={isSubmitting}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>

            {/* Enabled */}
            <div className="flex items-center pt-2">
              <input
                type="checkbox"
                id="enabled"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                disabled={isSubmitting}
              />
              <label
                htmlFor="enabled"
                className="ml-2 block text-sm text-gray-700 dark:text-gray-300"
              >
                {t('skills.enabled')}
              </label>
            </div>

            {/* Visibility */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('skills.visibility', { defaultValue: 'Visibility' })}
              </label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'private' | 'public')}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 transition-all duration-200"
                disabled={isSubmitting}
              >
                {getBuiltinContentVisibilityOptions(t, 'skills').map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {getBuiltinContentVisibilityDisplay(t, visibility, 'skills').longLabel}
              </p>
            </div>

            {/* Advanced — technical name */}
            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                {showAdvanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {t('skills.advanced')}
              </button>
              {showAdvanced && (
                <div className="mt-2 p-3 rounded-lg border border-gray-200 dark:border-gray-600" style={{ background: 'var(--hub-bg-2)' }}>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    {t('skills.technicalName')}
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setNameManuallyEdited(true);
                    }}
                    placeholder={t('skills.namePlaceholder')}
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 transition-all duration-200 hub-mono text-sm"
                    disabled={isSubmitting || isEditing}
                  />
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {t('skills.technicalNameHint')}
                  </p>
                </div>
              )}
            </div>
          </div>

          {warnings.length > 0 && (
            <div className="mt-4 p-3 rounded-lg border border-yellow-300 bg-yellow-50 dark:bg-yellow-900/20 dark:border-yellow-700">
              {warnings.map((w, i) => (
                <p key={i} className="text-xs text-yellow-700 dark:text-yellow-400">{w}</p>
              ))}
            </div>
          )}

          <div className="flex justify-end space-x-2 mt-6">
            <button type="button" onClick={onCancel} className="hub-btn" disabled={isSubmitting}>
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={isSubmitting} className="hub-btn primary">
              {isSubmitting ? t('common.saving') : t('common.save')}
            </button>
          </div>
          </>
          )}
        </form>
      </div>
    </div>
  );
};

const SkillsPage: React.FC = () => {
  const { t } = useTranslation();
  const { auth } = useAuth();
  const { showToast } = useToast();
  const { prompts, loading, error, setError, addPrompt, editPrompt, removePrompt } =
    useBuiltinPromptData();
  const { resources } = useBuiltinResourceData();

  const [showForm, setShowForm] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<BuiltinPrompt | null>(null);
  const [promptToDelete, setPromptToDelete] = useState<BuiltinPrompt | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Filters
  const [filterTag, setFilterTag] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  const isAdmin = auth.user?.isAdmin;

  const skills = useMemo(() => prompts.filter((p) => p.type === 'skill'), [prompts]);

  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    skills.forEach((p) => p.tags?.forEach((tag) => tagSet.add(tag)));
    return Array.from(tagSet).sort();
  }, [skills]);

  const filteredSkills = useMemo(() => {
    return skills.filter((p) => {
      if (filterTag && (!p.tags || !p.tags.includes(filterTag))) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matches =
          p.name.toLowerCase().includes(q) ||
          (p.title || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [skills, filterTag, searchQuery]);

  const resourcesByUri = useMemo(() => {
    const map = new Map<string, BuiltinResource>();
    resources.forEach((r) => map.set(r.uri, r));
    return map;
  }, [resources]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreate = async (data: Omit<BuiltinPrompt, 'id'>) => {
    const result = await addPrompt(data);
    if (result.success) {
      setShowForm(false);
    }
    return result;
  };

  const handleEdit = async (data: Omit<BuiltinPrompt, 'id'>) => {
    if (!editingPrompt) return { success: false, message: 'No skill selected' };
    const result = await editPrompt(editingPrompt.id, data);
    if (result.success) {
      setEditingPrompt(null);
    }
    return result;
  };

  const handleConfirmDelete = async () => {
    if (promptToDelete) {
      await removePrompt(promptToDelete.id);
      setPromptToDelete(null);
    }
  };

  const handleExportSkill = (skill: BuiltinPrompt) => {
    const content = buildSkillMarkdown(skill, resourcesByUri);
    const blob = new Blob([content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${skill.name}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopySkillLink = async (skill: BuiltinPrompt) => {
    const ok = await copyToClipboard(getSkillLink(skill));
    showToast(
      ok ? t('common.copySuccess', { defaultValue: 'Copied to clipboard' }) : t('common.copyFailed', { defaultValue: 'Copy failed' }),
      ok ? 'success' : 'error',
    );
  };

  return (
    <div>
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="hub-h1">{t('pages.skills.title')}</h1>
          <p className="hub-sub">
            <span className="hub-num">{skills.length}</span> {t('nav.skills').toLowerCase()}
          </p>
        </div>
        <button onClick={() => setShowForm(true)} className="hub-btn primary">
          <Plus size={13} /> {t('skills.add')}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {allTags.length > 0 && (
          <select
            value={filterTag}
            onChange={(e) => setFilterTag(e.target.value)}
            className="px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">{t('skills.filterAllTags')}</option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        )}
        <div
          className="hub-card flex items-center gap-2 px-2.5 flex-1 min-w-[180px]"
          style={{ height: 30, background: 'var(--hub-surface)', maxWidth: 360 }}
        >
          <Search size={13} style={{ color: 'var(--hub-ink-3)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('skills.searchPlaceholder')}
            className="flex-1 bg-transparent outline-none text-[13px]"
            style={{ color: 'var(--hub-ink)' }}
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="hub-icon-btn sm">
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          className="hub-card flex items-center justify-between gap-3 mb-4"
          style={{
            padding: '10px 14px',
            borderColor: 'oklch(0.85 0.1 25)',
            background: 'oklch(0.97 0.03 25)',
            color: 'oklch(0.4 0.18 25)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <X size={14} className="flex-shrink-0" />
            <span className="truncate text-[13px]">{error}</span>
          </div>
          <button className="hub-icon-btn sm" onClick={() => setError(null)}>
            <X size={13} />
          </button>
        </div>
      )}

      {loading ? (
        <div className="hub-card p-10 text-center" style={{ color: 'var(--hub-ink-3)' }}>
          {t('app.loading')}
        </div>
      ) : filteredSkills.length === 0 ? (
        <div className="hub-card p-10 text-center" style={{ color: 'var(--hub-ink-3)' }}>
          <div className="flex flex-col items-center gap-3">
            <div
              className="grid place-items-center"
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                border: '1px solid var(--hub-line)',
                background: 'var(--hub-bg-2)',
              }}
            >
              <Wand2 size={18} />
            </div>
            <div className="font-medium" style={{ color: 'var(--hub-ink-2)', fontSize: 13 }}>
              {t('skills.noSkills')}
            </div>
            <button
              onClick={() => setShowForm(true)}
              className="hub-btn ghost sm"
              style={{ color: 'var(--hub-accent)' }}
            >
              {t('skills.addFirst')}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredSkills.map((skill) => {
            const isExpanded = expandedIds.has(skill.id);
            const enabled = skill.enabled !== false;
            const args = skill.arguments || [];
            const linkedResources = skill.resources || [];
            return (
              <div key={skill.id} className="hub-card overflow-visible">
                <div
                  className="flex items-start gap-3 px-4 py-3"
                  style={{ borderBottom: '1px solid var(--hub-line-2)' }}
                >
                  <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => toggleExpand(skill.id)}
                          className="font-medium truncate text-left hover:underline"
                          aria-expanded={isExpanded}
                          style={{
                            fontSize: 13.5,
                            color: enabled ? 'var(--hub-ink)' : 'var(--hub-ink-3)',
                            background: 'transparent',
                            border: 0,
                            padding: 0,
                            cursor: 'pointer',
                          }}
                        >
                          {skill.title || skill.name}
                        </button>
                        <span
                          className="hub-mono"
                          style={{ fontSize: 11, color: 'var(--hub-ink-3)' }}
                        >
                          {skill.name}
                        </span>
                        <StatusDot
                          kind={enabled ? 'ok' : 'muted'}
                          label={enabled ? t('skills.active') : t('skills.inactive')}
                        />
                        {(() => {
                          const visibility = getBuiltinContentVisibilityDisplay(t, skill.visibility, 'skills');
                          return (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded border ${visibility.className}`}
                              title={visibility.longLabel}
                            >
                              {visibility.shortLabel}
                            </span>
                          );
                        })()}
                      </div>
                      {skill.description && (
                        <div
                          className="truncate mt-0.5"
                          style={{ fontSize: 12, color: 'var(--hub-ink-3)' }}
                        >
                          {skill.description}
                        </div>
                      )}
                      {/* Tags */}
                      {skill.tags && skill.tags.length > 0 && (
                        <div
                          className="flex items-center gap-1.5 mt-1 flex-wrap"
                          style={{ fontSize: 11.5 }}
                        >
                          {skill.tags.map((tag) => (
                            <span key={tag} className="hub-tag" style={{ fontSize: 10 }}>
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {/* Resources */}
                      {skill.resources && skill.resources.length > 0 && (
                        <div
                          className="truncate mt-0.5"
                          style={{ fontSize: 11.5, color: 'var(--hub-ink-3)' }}
                        >
                          {t('skills.resources')}:{' '}
                          {skill.resources
                            .map((uri) => {
                              const r = resourcesByUri.get(uri);
                              return r?.name || uri;
                            })
                            .join(', ')}
                        </div>
                      )}
                  </div>
                  <div className="flex items-center gap-1 ml-3">
                    {enabled && (skill.visibility ?? 'public') === 'public' && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopySkillLink(skill);
                        }}
                        className="hub-icon-btn sm"
                        title={t('skills.copyLink')}
                      >
                        <Link2 size={13} />
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleExportSkill(skill);
                      }}
                      className="hub-icon-btn sm"
                      title={t('skills.export')}
                    >
                      <Download size={13} />
                    </button>
                    {(isAdmin || canManageBuiltinContent(skill, auth.user)) && (
                      <>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingPrompt(skill);
                          }}
                          className="hub-icon-btn sm"
                          title={t('skills.edit')}
                        >
                          <Edit size={13} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPromptToDelete(skill);
                          }}
                          className="hub-icon-btn sm"
                          title={t('skills.delete')}
                          style={{ color: 'var(--hub-err)' }}
                        >
                          <Trash size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div
                    className="rounded-md"
                    style={{
                      border: '1px solid var(--hub-line)',
                      background: 'var(--hub-bg-2)',
                      padding: '10px 12px',
                    }}
                  >
                    <div className="hub-sect" style={{ marginBottom: 4 }}>
                      {t('skills.instructions')}
                    </div>
                    <pre
                      className="hub-mono"
                      style={{
                        fontSize: 12,
                        color: 'var(--hub-ink-2)',
                        lineHeight: 1.45,
                        maxHeight: isExpanded ? 'none' : 72,
                        overflow: isExpanded ? 'visible' : 'hidden',
                        whiteSpace: 'pre-wrap',
                        margin: 0,
                      }}
                    >
                      {skill.template}
                    </pre>
                  </div>
                </div>
                {isExpanded && args.length > 0 && (
                  <div
                    style={{
                      padding: '12px 16px 14px 38px',
                      background: 'var(--hub-bg-2)',
                      borderTop: '1px solid var(--hub-line-2)',
                    }}
                  >
                    {skill.arguments && skill.arguments.length > 0 && (
                      <div className="mt-3">
                        <div className="hub-sect" style={{ marginBottom: 5 }}>
                          {t('skills.inputContract')}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {skill.arguments.map((arg, i) => (
                            <div key={i} className="flex items-center gap-1.5 text-[12px]">
                              <code
                                className="hub-mono hub-tag accent"
                                style={{ fontSize: 11 }}
                              >
                                {'{{' + arg.name + '}}'}
                              </code>
                              {arg.required && (
                                <span style={{ color: 'var(--hub-err)', fontSize: 11 }}>*</span>
                              )}
                              {arg.description && (
                                <span style={{ color: 'var(--hub-ink-3)' }}>
                                  — {arg.description}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {isExpanded && skill.expectedOutput && skill.expectedOutput.length > 0 && (
                  <div
                    style={{
                      padding: '12px 16px 14px 38px',
                      background: 'var(--hub-bg-2)',
                      borderTop: '1px solid var(--hub-line-2)',
                    }}
                  >
                    <div className="hub-sect" style={{ marginBottom: 5 }}>
                      {t('skills.expectedOutput')}
                    </div>
                    <div className="space-y-1.5">
                      {skill.expectedOutput.map((c, i) => (
                        <div key={i} style={{ fontSize: 12, color: 'var(--hub-ink-2)', lineHeight: 1.45 }}>
                          <span className="hub-mono hub-tag accent" style={{ fontSize: 11 }}>
                            {c.name}
                          </span>
                          {c.required && (
                            <span style={{ color: 'var(--hub-err)', fontSize: 11, marginLeft: 4 }}>*</span>
                          )}
                          <span style={{ color: 'var(--hub-ink-3)' }}> — {c.expectedValue}</span>
                          {c.description && (
                            <div style={{ color: 'var(--hub-ink-3)', fontSize: 11.5, marginTop: 1 }}>
                              {c.description}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div
                  className="flex justify-between items-center px-4 py-2"
                  style={{
                    borderTop: '1px solid var(--hub-line-2)',
                    background: 'var(--hub-bg-2)',
                    fontSize: 12,
                    color: 'var(--hub-ink-3)',
                  }}
                >
                  <div className="hub-mono">
                    <span style={{ color: 'var(--hub-ink-2)' }}>{args.length}</span>{' '}
                    {t('skills.arguments').toLowerCase()} -{' '}
                    <span style={{ color: 'var(--hub-ink-2)' }}>{linkedResources.length}</span>{' '}
                    {t('skills.resources').toLowerCase()}
                  </div>
                  <button
                    className="hub-btn ghost sm"
                    style={{ color: 'var(--hub-ink-3)' }}
                    onClick={() => toggleExpand(skill.id)}
                  >
                    {isExpanded ? t('common.close') : t('common.view')}
                    <ChevronDown
                      size={11}
                      style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                    />
                  </button>
                </div>
              </div>
            );
          })}
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center justify-center text-[var(--hub-ink-3)] hover:text-[var(--hub-ink-2)] transition-colors"
            style={{
              border: '1px dashed var(--hub-line)',
              borderRadius: 10,
              minHeight: 220,
              background: 'transparent',
              cursor: 'pointer',
            }}
          >
            <div className="text-center">
              <div
                className="grid place-items-center mx-auto mb-2"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  border: '1px solid var(--hub-line)',
                }}
              >
                <Plus size={16} />
              </div>
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--hub-ink-2)' }}>
                {t('skills.add')}
              </div>
              <div style={{ fontSize: 12, marginTop: 2 }}>{t('skills.addNew')}</div>
            </div>
          </button>
        </div>
      )}

      {/* Add form dialog */}
      {showForm && (
        <SkillFormDialog
          resources={resources}
          onSave={handleCreate}
          onCancel={() => setShowForm(false)}
        />
      )}

      {/* Edit form dialog */}
      {editingPrompt && (
        <SkillFormDialog
          prompt={editingPrompt}
          resources={resources}
          onSave={handleEdit}
          onCancel={() => setEditingPrompt(null)}
        />
      )}

      {/* Delete confirmation */}
      <ConfirmDialog
        isOpen={!!promptToDelete}
        onClose={() => setPromptToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={t('skills.confirmDelete')}
        message={t('skills.deleteWarning', { name: promptToDelete?.name || '' })}
        variant="danger"
      />
    </div>
  );
};

export default SkillsPage;
