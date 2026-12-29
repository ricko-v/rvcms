import { describe, expect, it } from 'vitest';
import {
  createRVCMS,
  DEFAULT_THEME_PRESETS,
  MemoryDatabaseAdapter,
} from '../src/index.js';

describe('admin appearance settings', () => {
  it('persists independent admin theme customization, preserves it on theme switch, validates inputs, and resets cleanly', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      collections: [],
    });
    await cms.init();

    // Defaults include all 4 curated studio presets out of the box
    expect(Object.keys(DEFAULT_THEME_PRESETS)).toEqual([
      'light',
      'dark',
      'compact',
      'editorial',
    ]);
    expect(DEFAULT_THEME_PRESETS.light?.label).toBe('Studio Light');
    expect(DEFAULT_THEME_PRESETS.dark?.label).toBe('Obsidian Dark');
    expect(DEFAULT_THEME_PRESETS.compact?.label).toBe('Studio Compact');
    expect(DEFAULT_THEME_PRESETS.editorial?.label).toBe('Warm Paper');
    expect(await cms.setActiveTheme('editorial')).toBe('editorial');
    expect(await cms.setActiveTheme('light')).toBe('light');

    const initial = await cms.getAdminAppearance();
    expect(initial.activeTheme).toBe('light');
    expect(initial.customization).toEqual({});

    // Update theme + custom appearance tokens
    const updated = await cms.updateAdminAppearance({
      theme: 'dark',
      customization: {
        primaryColor: '#4f46e5',
        borderRadius: 12,
        siderBg: '#101418',
        headerBg: '#151b23',
        brandTitle: 'Acme Studio',
        brandLogo: '/api/cms/media/file/logo.png',
      },
    });
    expect(updated).toEqual({
      activeTheme: 'dark',
      customization: {
        primaryColor: '#4f46e5',
        borderRadius: 12,
        siderBg: '#101418',
        headerBg: '#151b23',
        brandTitle: 'Acme Studio',
        brandLogo: '/api/cms/media/file/logo.png',
      },
    });

    // Switching active theme via legacy setActiveTheme preserves customization
    expect(await cms.setActiveTheme('light')).toBe('light');
    const afterSwitch = await cms.getAdminAppearance();
    expect(afterSwitch.activeTheme).toBe('light');
    expect(afterSwitch.customization.primaryColor).toBe('#4f46e5');
    expect(afterSwitch.customization.brandTitle).toBe('Acme Studio');

    // Validation rejects invalid hex, out-of-range radius, and unsafe logo URL
    await expect(
      cms.updateAdminAppearance({
        customization: { primaryColor: 'not-a-hex' },
      }),
    ).rejects.toThrow();
    await expect(
      cms.updateAdminAppearance({
        customization: { borderRadius: 99 },
      }),
    ).rejects.toThrow();
    await expect(
      cms.updateAdminAppearance({
        customization: { brandLogo: 'javascript:alert(1)' },
      }),
    ).rejects.toThrow();
    await expect(
      cms.updateAdminAppearance({
        customization: { brandLogo: '//evil.com/logo.png' },
      }),
    ).rejects.toThrow();

    // Reset customization clears overrides while keeping activeTheme
    const reset = await cms.updateAdminAppearance({ resetCustomization: true });
    expect(reset).toEqual({
      activeTheme: 'light',
      customization: {},
    });
  });
});
