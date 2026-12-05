import { get } from 'svelte/store';
import { describe, expect, it } from 'vitest';
import { Lang } from '../constants/lang';
import { en } from './en-US';
import { zh } from './zh-CN';
import { locale, t } from './index.svelte.ts';

// Issue #76: English is the default interface language. Before settings load (no setLocale call
// yet), every window must render English, otherwise each one flashes Chinese first. Issue #139:
// this used to regex index.svelte.ts's source; the svelte plugin in vitest.config.ts compiles its
// runes, so the module's real initial state is asserted here. vitest gives each test file its
// own module graph, so nothing has called setLocale before these run. What t() reads is pinned,
// not the runes initialiser: the locale store's subscription re-syncs the runes state to the
// store's value on import, so the store's initial value is the one a window actually shows.

describe('default interface language', () => {
  it('t() renders English before any language is set', () => {
    expect(en.titlebar.settings).not.toBe(zh.titlebar.settings);
    expect(t('titlebar.settings')).toBe(en.titlebar.settings);
  });

  it('the backwards-compatible locale store starts at en-US', () => {
    expect(get(locale)).toBe(Lang.ENUS);
  });
});
