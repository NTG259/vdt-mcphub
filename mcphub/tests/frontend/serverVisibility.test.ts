import {
  getServerVisibilityDisplay,
  getServerVisibilityOptions,
  normalizeServerVisibility,
} from '../../frontend/src/utils/serverVisibility';

const t = (_key: string, options?: { defaultValue?: string }) => options?.defaultValue || _key;

describe('serverVisibility', () => {
  it('defaults missing visibility values to private labels', () => {
    expect(normalizeServerVisibility(undefined)).toBe('private');

    expect(getServerVisibilityDisplay(t, undefined)).toEqual({
      value: 'private',
      shortLabel: 'Private',
      longLabel: 'Private — only the owner and admins',
      className: 'bg-[var(--hub-bg-2)] text-[var(--hub-ink-2)] border-[var(--hub-line-2)]',
    });
  });

  it('exposes only private and public options (group visibility was removed)', () => {
    expect(getServerVisibilityOptions(t)).toEqual([
      { value: 'private', label: 'Private', disabled: false },
      { value: 'public', label: 'Public', disabled: false },
    ]);
  });
});
