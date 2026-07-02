export type BuiltinContentVisibility = 'private' | 'public';

type VisibilityTranslator = (key: string, options?: { defaultValue?: string }) => string;

type VisibilityDisplay = {
  value: BuiltinContentVisibility;
  shortLabel: string;
  longLabel: string;
  className: string;
};

type VisibilityOption = {
  value: BuiltinContentVisibility;
  label: string;
  disabled: boolean;
};

const VISIBILITY_META: Record<
  BuiltinContentVisibility,
  {
    shortFallback: string;
    longFallback: string;
    className: string;
  }
> = {
  private: {
    shortFallback: 'Private',
    longFallback: 'Private — only you and admins',
    className: 'bg-[var(--hub-bg-2)] text-[var(--hub-ink-2)] border-[var(--hub-line-2)]',
  },
  public: {
    shortFallback: 'Public',
    longFallback: 'Public — every authenticated user',
    className: 'bg-[oklch(0.97_0.03_145)] text-[oklch(0.42_0.12_145)] border-[oklch(0.88_0.04_145)]',
  },
};

export const normalizeBuiltinContentVisibility = (visibility?: string): BuiltinContentVisibility => {
  if (visibility === 'public') {
    return visibility;
  }
  return 'private';
};

// i18nPrefix should be a namespace already used by the calling page, e.g. 'skills' or
// 'builtinResources', to keep each page's own string convention (see locales/en.json).
export const getBuiltinContentVisibilityDisplay = (
  t: VisibilityTranslator,
  visibility: string | undefined,
  i18nPrefix: string,
): VisibilityDisplay => {
  const value = normalizeBuiltinContentVisibility(visibility);
  const meta = VISIBILITY_META[value];
  const capitalized = value === 'private' ? 'Private' : 'Public';

  return {
    value,
    shortLabel: t(`${i18nPrefix}.visibility${capitalized}Short`, { defaultValue: meta.shortFallback }),
    longLabel: t(`${i18nPrefix}.visibility${capitalized}`, { defaultValue: meta.longFallback }),
    className: meta.className,
  };
};

export const getBuiltinContentVisibilityOptions = (
  t: VisibilityTranslator,
  i18nPrefix: string,
): VisibilityOption[] => {
  return [
    {
      value: 'private',
      label: t(`${i18nPrefix}.visibilityPrivateShort`, { defaultValue: 'Private' }),
      disabled: false,
    },
    {
      value: 'public',
      label: t(`${i18nPrefix}.visibilityPublicShort`, { defaultValue: 'Public' }),
      disabled: false,
    },
  ];
};
