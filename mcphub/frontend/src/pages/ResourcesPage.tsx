import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BuiltinResource } from '@/types';
import { useBuiltinResourceData } from '@/hooks/useBuiltinResourceData';
import { useAuth } from '@/contexts/AuthContext';
import { Edit, Trash, Plus, FileText, X, ChevronDown, Search, Lock, ShieldAlert } from 'lucide-react';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { StatusDot } from '@/components/ui/StatusDot';
import { canManageBuiltinContent } from '@/utils/builtinContentPermissions';
import {
  getBuiltinContentVisibilityDisplay,
  getBuiltinContentVisibilityOptions,
  normalizeBuiltinContentVisibility,
} from '@/utils/builtinVisibility';

interface ResourceFormDialogProps {
  resource?: BuiltinResource | null;
  isAdmin: boolean;
  onSave: (data: Omit<BuiltinResource, 'id'>) => Promise<{ success: boolean; message?: string }>;
  onCancel: () => void;
}

const generateUriFromName = (nameValue: string): string => {
  const slug = nameValue
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `resource://${slug}` : '';
};

const ResourceFormDialog: React.FC<ResourceFormDialogProps> = ({
  resource,
  isAdmin,
  onSave,
  onCancel,
}) => {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEditing = !!resource;
  const [showAdvanced, setShowAdvanced] = useState(isEditing);
  const [uri, setUri] = useState(resource?.uri || '');
  const [uriManuallyModified, setUriManuallyModified] = useState(isEditing);
  const [name, setName] = useState(resource?.name || '');
  const [description, setDescription] = useState(resource?.description || '');
  const [mimeType, setMimeType] = useState(resource?.mimeType || 'text/plain');
  const [content, setContent] = useState(resource?.content || '');
  const [enabled, setEnabled] = useState(resource?.enabled !== false);
  const [sensitive, setSensitive] = useState(isAdmin && resource?.sensitive === true);
  const [visibility, setVisibility] = useState(normalizeBuiltinContentVisibility(resource?.visibility));

  const handleNameChange = (value: string) => {
    setName(value);
    if (!isEditing && !uriManuallyModified) {
      setUri(generateUriFromName(value));
    }
  };

  const handleUriChange = (value: string) => {
    setUri(value);
    if (!isEditing) {
      setUriManuallyModified(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError(t('builtinResources.nameRequired'));
      return;
    }
    if (!uri.trim()) {
      setError(t('builtinResources.uriRequired'));
      return;
    }
    if (!content.trim()) {
      setError(t('builtinResources.contentRequired'));
      return;
    }

    setIsSubmitting(true);
    try {
      const data: Omit<BuiltinResource, 'id'> & { name?: string | null; description?: string | null } = {
        uri: uri.trim(),
        name: name.trim() || null,
        description: description.trim() || null,
        mimeType: mimeType.trim() || 'text/plain',
        content,
        enabled,
        type: 'static',
        sensitive: isAdmin ? sensitive : false,
        visibility,
      };
      const result = await onSave(data as Omit<BuiltinResource, 'id'>);
      if (!result.success) {
        setError(result.message || t('builtinResources.saveError'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('builtinResources.saveError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-800 p-8 rounded-xl shadow-2xl max-w-3xl w-full mx-4 border border-gray-100 dark:border-gray-700 max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-6">
            {resource ? t('builtinResources.edit') : t('builtinResources.addNew')}
          </h2>

          {error && (
            <div className="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 mb-6 rounded-md">
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}

          <div className="space-y-5">
            {/* Name - required */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('builtinResources.name')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder={t('builtinResources.namePlaceholder')}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 transition-all duration-200"
                disabled={isSubmitting}
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('builtinResources.description')}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('builtinResources.descriptionPlaceholder')}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 transition-all duration-200"
                disabled={isSubmitting}
              />
            </div>

            {/* Content - required */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('builtinResources.content')} <span className="text-red-500">*</span>
              </label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={t('builtinResources.contentPlaceholder')}
                rows={8}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-mono text-sm transition-all duration-200"
                disabled={isSubmitting}
              />
            </div>

            {/* Sensitive — admin only */}
            {isAdmin && (
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="sensitive"
                  checked={sensitive}
                  onChange={(e) => setSensitive(e.target.checked)}
                  className="h-4 w-4 text-orange-600 border-gray-300 rounded focus:ring-orange-500"
                  disabled={isSubmitting}
                />
                <label
                  htmlFor="sensitive"
                  className="ml-2 block text-sm text-gray-700 dark:text-gray-300"
                >
                  {t('builtinResources.sensitive')}
                  <span className="ml-1.5 text-xs text-gray-400">
                    {t('builtinResources.sensitiveLabel')}
                  </span>
                </label>
              </div>
            )}

            {/* Visibility */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {t('builtinResources.visibility', { defaultValue: 'Visibility' })}
              </label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'private' | 'public')}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 transition-all duration-200"
                disabled={isSubmitting}
              >
                {getBuiltinContentVisibilityOptions(t, 'builtinResources').map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {getBuiltinContentVisibilityDisplay(t, visibility, 'builtinResources').longLabel}
              </p>
            </div>

            {sensitive && (
              <div className="flex items-start gap-2 rounded-lg border border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/30 p-3">
                <ShieldAlert size={15} className="mt-0.5 flex-shrink-0 text-orange-500" />
                <p className="text-xs text-orange-700 dark:text-orange-300">
                  {t('builtinResources.sensitiveWarning')}
                </p>
              </div>
            )}

            {/* Advanced settings */}
            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                disabled={isSubmitting}
              >
                <ChevronDown
                  size={13}
                  style={{
                    transform: showAdvanced ? 'rotate(0deg)' : 'rotate(-90deg)',
                    transition: 'transform 0.15s',
                  }}
                />
                {t('builtinResources.advancedSettings')}
              </button>

              {showAdvanced && (
                <div className="mt-4 space-y-4 pl-4 border-l-2 border-gray-100 dark:border-gray-700">
                  {/* URI */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      {t('builtinResources.uri')} <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={uri}
                        onChange={(e) => handleUriChange(e.target.value)}
                        placeholder={t('builtinResources.uriPlaceholder')}
                        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-mono text-sm transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
                        disabled={isEditing || isSubmitting}
                      />
                      {isEditing && (
                        <Lock
                          size={13}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                          title={t('builtinResources.uriLocked')}
                        />
                      )}
                    </div>
                    <p className="mt-1 text-xs text-gray-400">
                      {isEditing
                        ? t('builtinResources.uriLockedDescription')
                        : t('builtinResources.uriAutoGeneratedHint')}
                    </p>
                  </div>

                  {/* Enabled */}
                  <div className="flex items-center">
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
                      {t('builtinResources.enabled')}
                    </label>
                  </div>

                  {/* MIME Type */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      {t('builtinResources.mimeType')}
                    </label>
                    <input
                      type="text"
                      value={mimeType}
                      onChange={(e) => setMimeType(e.target.value)}
                      placeholder="MIME type for the content, e.g. text/markdown"
                      className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 transition-all duration-200"
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end space-x-2 mt-6">
            <button type="button" onClick={onCancel} className="hub-btn" disabled={isSubmitting}>
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={isSubmitting} className="hub-btn primary">
              {isSubmitting ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const ResourcesPage: React.FC = () => {
  const { t } = useTranslation();
  const { auth } = useAuth();
  const { resources, loading, error, setError, addResource, editResource, removeResource } =
    useBuiltinResourceData();

  const [showForm, setShowForm] = useState(false);
  const [editingResource, setEditingResource] = useState<BuiltinResource | null>(null);
  const [resourceToDelete, setResourceToDelete] = useState<BuiltinResource | null>(null);
  const [forceDeleteData, setForceDeleteData] = useState<{ resource: BuiltinResource; skills: string[] } | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [filterType, setFilterType] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  const isAdmin = auth.user?.isAdmin;

  const filteredResources = useMemo(() => {
    return resources.filter((r) => {
      if (filterType && (r.type || 'static') !== filterType) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matches =
          r.uri.toLowerCase().includes(q) ||
          (r.name || '').toLowerCase().includes(q) ||
          (r.description || '').toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [resources, filterType, searchQuery]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreate = async (data: Omit<BuiltinResource, 'id'>) => {
    const result = await addResource(data);
    if (result.success) {
      setShowForm(false);
    }
    return result;
  };

  const handleEdit = async (data: Omit<BuiltinResource, 'id'>) => {
    if (!editingResource) return { success: false, message: 'No resource selected' };
    const result = await editResource(editingResource.id, data);
    if (result.success) {
      setEditingResource(null);
    }
    return result;
  };

  const handleConfirmDelete = async () => {
    if (!resourceToDelete) return;
    const result = await removeResource(resourceToDelete.id);
    if (result.success) {
      setResourceToDelete(null);
    } else if (!result.success && result.code === 'RESOURCE_IN_USE') {
      setForceDeleteData({ resource: resourceToDelete, skills: result.skills });
      setResourceToDelete(null);
    }
  };

  const handleForceDelete = async () => {
    if (!forceDeleteData) return;
    await removeResource(forceDeleteData.resource.id, true);
    setForceDeleteData(null);
  };

  return (
    <div>
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="hub-h1">{t('pages.resources.title')}</h1>
          <p className="hub-sub">
            <span className="hub-num">{resources.length}</span>{' '}
            {t('nav.resources').toLowerCase()}
          </p>
        </div>
        <button onClick={() => setShowForm(true)} className="hub-btn primary">
          <Plus size={13} /> {t('builtinResources.add')}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Types</option>
          <option value="safety">Safety</option>
          <option value="static">Static</option>
        </select>
        <div
          className="hub-card flex items-center gap-2 px-2.5 flex-1 min-w-[180px]"
          style={{ height: 30, background: 'var(--hub-surface)', maxWidth: 360 }}
        >
          <Search size={13} style={{ color: 'var(--hub-ink-3)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search resources by name, URI, or description"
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
      ) : filteredResources.length === 0 ? (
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
              <FileText size={18} />
            </div>
            <div className="font-medium" style={{ color: 'var(--hub-ink-2)', fontSize: 13 }}>
              {t('builtinResources.noResources')}
            </div>
            <button
              onClick={() => setShowForm(true)}
              className="hub-btn ghost sm"
              style={{ color: 'var(--hub-accent)' }}
            >
              {t('builtinResources.addFirst')}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredResources.map((resource) => {
            const isExpanded = expandedIds.has(resource.id);
            const enabled = resource.enabled !== false;
            const rType = resource.type || 'static';
            const isSafety = rType === 'safety';
            const isSensitive = resource.sensitive === true;
            return (
              <div key={resource.id} className="hub-card overflow-visible">
                <div
                  className="flex items-start gap-3 px-4 py-3"
                  style={{ borderBottom: '1px solid var(--hub-line-2)' }}
                >
                  <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => toggleExpand(resource.id)}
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
                          {resource.name || resource.uri}
                        </button>
                        {resource.name && (
                          <span
                            className="hub-mono truncate"
                            style={{ fontSize: 11.5, color: 'var(--hub-ink-3)' }}
                          >
                            {resource.uri}
                          </span>
                        )}
                        {/* Type badge */}
                        <span
                          className="hub-tag"
                          style={{
                            fontSize: 10,
                            ...(isSafety && {
                              background: 'oklch(0.93 0.08 145)',
                              color: 'oklch(0.35 0.15 145)',
                              borderColor: 'oklch(0.85 0.1 145)',
                            }),
                          }}
                        >
                          {rType}
                        </span>
                        {/* Sensitive badge */}
                        {isSensitive && (
                          <span
                            className="hub-tag flex items-center gap-1"
                            style={{
                              fontSize: 10,
                              background: 'oklch(0.94 0.06 55)',
                              color: 'oklch(0.45 0.15 55)',
                              borderColor: 'oklch(0.87 0.1 55)',
                            }}
                            title={t('builtinResources.sensitiveLabel')}
                          >
                            <Lock size={9} />
                            {t('builtinResources.sensitive')}
                          </span>
                        )}
                        <StatusDot
                          kind={enabled ? 'ok' : 'muted'}
                          label={
                            enabled
                              ? t('builtinResources.active')
                              : t('builtinResources.inactive')
                          }
                        />
                        {resource.mimeType && (
                          <span className="hub-tag accent" style={{ fontSize: 10 }}>
                            {resource.mimeType}
                          </span>
                        )}
                        {(() => {
                          const visibility = getBuiltinContentVisibilityDisplay(t, resource.visibility, 'builtinResources');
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
                      {resource.description && (
                        <div
                          className="truncate mt-0.5"
                          style={{ fontSize: 12, color: 'var(--hub-ink-3)' }}
                        >
                          {resource.description}
                        </div>
                      )}
                  </div>
                  {(isAdmin || canManageBuiltinContent(resource, auth.user)) && (
                    <div className="flex items-center gap-1 ml-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingResource(resource);
                        }}
                        className="hub-icon-btn sm"
                        title={t('builtinResources.edit')}
                      >
                        <Edit size={13} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setResourceToDelete(resource);
                        }}
                        className="hub-icon-btn sm"
                        title={t('builtinResources.delete')}
                        style={{ color: 'var(--hub-err)' }}
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  )}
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
                      {t('builtinResources.content')}
                    </div>
                    {resource.contentRedacted ? (
                      <div
                        className="flex items-center gap-2"
                        style={{ color: 'oklch(0.45 0.15 55)', fontSize: 12 }}
                      >
                        <Lock size={12} className="flex-shrink-0" />
                        <span>{t('builtinResources.contentRedacted')}</span>
                      </div>
                    ) : (
                      <pre
                        className="hub-mono"
                        style={{
                          fontSize: 12,
                          color: 'var(--hub-ink-2)',
                          lineHeight: 1.45,
                          maxHeight: isExpanded ? 'none' : 88,
                          overflow: isExpanded ? 'visible' : 'hidden',
                          whiteSpace: 'pre-wrap',
                          margin: 0,
                        }}
                      >
                        {resource.content}
                      </pre>
                    )}
                  </div>
                </div>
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
                    <span style={{ color: 'var(--hub-ink-2)' }}>{rType}</span> -{' '}
                    <span style={{ color: 'var(--hub-ink-2)' }}>
                      {resource.mimeType || 'text/plain'}
                    </span>
                  </div>
                  <button
                    className="hub-btn ghost sm"
                    style={{ color: 'var(--hub-ink-3)' }}
                    onClick={() => toggleExpand(resource.id)}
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
                {t('builtinResources.add')}
              </div>
              <div style={{ fontSize: 12, marginTop: 2 }}>{t('builtinResources.addNew')}</div>
            </div>
          </button>
        </div>
      )}

      {/* Add form dialog */}
      {showForm && (
        <ResourceFormDialog
          isAdmin={!!isAdmin}
          onSave={handleCreate}
          onCancel={() => setShowForm(false)}
        />
      )}

      {/* Edit form dialog */}
      {editingResource && (
        <ResourceFormDialog
          resource={editingResource}
          isAdmin={!!isAdmin}
          onSave={handleEdit}
          onCancel={() => setEditingResource(null)}
        />
      )}

      {/* Delete confirmation */}
      <ConfirmDialog
        isOpen={!!resourceToDelete}
        onClose={() => setResourceToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={t('builtinResources.confirmDelete')}
        message={t('builtinResources.deleteWarning', {
          name: resourceToDelete?.name || resourceToDelete?.uri || '',
        })}
        variant="danger"
      />

      {/* Force delete dialog — shown when resource is in use by prompts */}
      {forceDeleteData && (
        <div
          className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setForceDeleteData(null); }}
        >
          <div className="hub-card max-w-md w-full" role="dialog" aria-modal="true">
            <div className="p-6">
              <div className="flex items-start gap-3">
                <div className="flex-shrink-0">
                  <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
                  </svg>
                </div>
                <div className="flex-1">
                  <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 mb-2">
                    {t('builtinResources.confirmDelete')}
                  </h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                    {t('builtinResources.deleteInUseWarning', {
                      name: forceDeleteData.resource.name || forceDeleteData.resource.uri,
                    })}
                  </p>
                  <div
                    className="rounded-lg border mb-3"
                    style={{
                      borderColor: 'var(--hub-line)',
                      background: 'var(--hub-bg-2)',
                      padding: '8px 12px',
                    }}
                  >
                    <p className="text-xs font-medium mb-1.5" style={{ color: 'var(--hub-ink-2)' }}>
                      {t('builtinResources.referencedBySkills')}
                    </p>
                    <ul className="space-y-0.5">
                      {forceDeleteData.skills.map((skill) => (
                        <li key={skill} className="flex items-center gap-1.5 text-sm" style={{ color: 'var(--hub-ink)' }}>
                          <span className="w-1.5 h-1.5 rounded-full bg-red-400 flex-shrink-0" />
                          <span className="hub-mono">{skill}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-xs" style={{ color: 'var(--hub-ink-3)' }}>
                    {t('builtinResources.deleteInUseNote')}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-5">
                <button className="hub-btn" onClick={() => setForceDeleteData(null)}>
                  {t('common.cancel')}
                </button>
                <button className="hub-btn danger" onClick={handleForceDelete}>
                  {t('builtinResources.deleteAnyway')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResourcesPage;
