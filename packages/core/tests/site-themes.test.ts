import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  createRVCMS,
  DEFAULT_SITE_THEMES,
  defineTheme,
  editorialPaperTheme,
  generateOpenApiSpec,
  getSiteThemeDarkTokens,
  getSiteThemeLightTokens,
  MemoryDatabaseAdapter,
  resolveConfig,
  resolveSiteTheme,
  ValidationError,
} from '../src/index.js';

function makeCustomTheme(id = 'custom-nord') {
  return defineTheme({
    id,
    name: 'Nord Studio',
    description: 'Cool slate Nordic theme.',
    category: 'custom',
    tokens: {
      canvas: '#eceff4',
      surface: '#ffffff',
      surfaceAlt: '#e5e9f0',
      ink: '#2e3440',
      muted: '#4c566a',
      subtle: '#7b88a1',
      border: '#d8dee9',
      accent: '#5e81ac',
      accentInk: '#ffffff',
      radius: 12,
      maxWidth: 1140,
    },
    layout: {
      colorMode: 'light',
      fontPairing: 'modern',
      headerStyle: 'sticky',
      heroStyle: 'clean-centered',
      cardStyle: 'bordered',
      footerStyle: 'minimal',
    },
    settings: [
      {
        key: 'showBadge',
        label: 'Show Hero Badge',
        type: 'boolean',
        defaultValue: true,
      },
      {
        key: 'density',
        label: 'Card Density',
        type: 'select',
        defaultValue: 'normal',
        options: [
          { label: 'Compact', value: 'compact' },
          { label: 'Normal', value: 'normal' },
        ],
      },
    ],
  });
}

describe('site themes (@rvcms/core)', () => {
  it('validates theme definitions with defineTheme()', () => {
    const valid = makeCustomTheme();
    expect(valid.id).toBe('custom-nord');
    expect(DEFAULT_SITE_THEMES).toHaveLength(5);

    expect(() =>
      defineTheme({
        ...valid,
        id: 'Bad_ID!',
      }),
    ).toThrow(ConfigError);

    expect(() =>
      defineTheme({
        ...valid,
        tokens: { ...valid.tokens, accent: 'not-a-color' },
      }),
    ).toThrow(ConfigError);

    expect(() =>
      defineTheme({
        ...valid,
        tokens: { ...valid.tokens, radius: 64 },
      }),
    ).toThrow(ConfigError);

    expect(() =>
      defineTheme({
        ...valid,
        tokens: { ...valid.tokens, maxWidth: 400 },
      }),
    ).toThrow(ConfigError);

    expect(() =>
      defineTheme({
        ...valid,
        settings: [
          { key: '__proto__', label: 'Bad', type: 'boolean' },
        ],
      }),
    ).toThrow(ConfigError);

    expect(() =>
      defineTheme({
        ...valid,
        settings: [
          { key: 'mode', label: 'Mode', type: 'select' },
        ],
      }),
    ).toThrow(ConfigError);
  });

  it('registers 5 built-in themes by default and supports custom theme append & override', () => {
    const base = resolveConfig({ db: new MemoryDatabaseAdapter() });
    expect(base.defaultSiteTheme).toBe('editorial-paper');
    expect(base.siteThemes.map((t) => t.id)).toEqual([
      'editorial-paper',
      'saas-obsidian',
      'boutique-commerce',
      'swiss-studio',
      'clean-corporate',
    ]);

    const overriddenEditorial = defineTheme({
      ...editorialPaperTheme(),
      name: 'Editorial Paper Custom',
    });
    const custom = makeCustomTheme();
    const resolved = resolveConfig({
      db: new MemoryDatabaseAdapter(),
      themes: [overriddenEditorial, custom],
      defaultSiteTheme: 'custom-nord',
    });
    expect(resolved.defaultSiteTheme).toBe('custom-nord');
    expect(resolved.siteThemes).toHaveLength(6);
    expect(resolved.siteThemeMap.get('editorial-paper')?.name).toBe(
      'Editorial Paper Custom',
    );
    expect(resolved.siteThemeMap.get('saas-obsidian')?.layout.headerStyle).toBe('floating');
    expect(resolved.siteThemeMap.get('saas-obsidian')?.layout.sectionLayout).toBe('bento');
    expect(resolved.siteThemeMap.get('swiss-studio')?.layout.headerStyle).toBe('swiss-bar');
    expect(resolved.siteThemeMap.get('swiss-studio')?.layout.sectionLayout).toBe('swiss-grid');

    const darkAccent = resolveSiteTheme(editorialPaperTheme(), {
      accent: '#1d4ed8',
    });
    expect(darkAccent.tokens.accentInk).toBe('#ffffff');
    const brightAccent = resolveSiteTheme(editorialPaperTheme(), {
      accent: '#38bdf8',
    });
    expect(brightAccent.tokens.accentInk).toBe('#0b1220');

    for (const def of DEFAULT_SITE_THEMES) {
      const light = getSiteThemeLightTokens(def);
      const dark = getSiteThemeDarkTokens(def);
      expect(light.canvas).toMatch(/^#/);
      expect(dark.canvas).toMatch(/^#/);
      expect(light.canvas).not.toBe(dark.canvas);
    }

    expect(() =>
      resolveConfig({
        db: new MemoryDatabaseAdapter(),
        themes: [makeCustomTheme('dup-theme'), makeCustomTheme('dup-theme')],
      }),
    ).toThrow(ConfigError);

    expect(() =>
      resolveConfig({
        db: new MemoryDatabaseAdapter(),
        defaultSiteTheme: 'non-existent',
      }),
    ).toThrow(ConfigError);
  });

  it('persists active theme, preserves per-theme customizations, previews, and resets cleanly', async () => {
    const cms = await createRVCMS({
      db: new MemoryDatabaseAdapter(),
      themes: [makeCustomTheme()],
    });
    const req = {
      user: {
        id: 'u1',
        email: 'admin@rvcms.dev',
        name: 'Admin',
        role: 'admin' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };

    const initial = await cms.getSiteThemeState();
    expect(initial.activeThemeId).toBe('editorial-paper');
    expect(initial.customizationsByTheme).toEqual({});

    // Customize editorial-paper
    await cms.updateSiteTheme(
      {
        activeThemeId: 'editorial-paper',
        customization: {
          accent: '#c2410c',
          radius: 8,
          customSettings: { showHeroMeta: false },
        },
      },
      req,
    );

    // Switch to saas-obsidian and customize it too
    const switched = await cms.updateSiteTheme(
      {
        activeThemeId: 'saas-obsidian',
        customization: {
          accent: '#818cf8',
        },
      },
      req,
    );
    expect(switched.activeThemeId).toBe('saas-obsidian');
    expect(switched.customizationsByTheme['editorial-paper']?.accent).toBe('#c2410c');
    expect(switched.customizationsByTheme['saas-obsidian']?.accent).toBe('#818cf8');

    // Preview editorial-paper without changing active theme
    const preview = await cms.getResolvedSiteTheme('editorial-paper');
    expect(preview.isPreview).toBe(true);
    expect(preview.id).toBe('editorial-paper');
    expect(preview.tokens.accent).toBe('#c2410c');
    expect(preview.tokens.radius).toBe(8);
    expect(preview.customValues.showHeroMeta).toBe(false);

    // Unknown preview ID safely falls back to active theme
    const fallbackPreview = await cms.getResolvedSiteTheme('does-not-exist');
    expect(fallbackPreview.isPreview).toBe(false);
    expect(fallbackPreview.id).toBe('saas-obsidian');

    // Clear a single customization key with null
    const cleared = await cms.updateSiteTheme({
      themeId: 'editorial-paper',
      customization: { accent: null },
    });
    expect(cleared.customizationsByTheme['editorial-paper']?.accent).toBeUndefined();
    expect(cleared.customizationsByTheme['editorial-paper']?.radius).toBe(8);

    // Strict validation rejects bad color & prototype keys
    await expect(
      cms.updateSiteTheme({
        themeId: 'editorial-paper',
        customization: { accent: 'red; background:url(x)' },
      }),
    ).rejects.toThrow(ValidationError);

    await expect(
      cms.updateSiteTheme({
        themeId: 'custom-nord',
        customization: {
          customSettings: JSON.parse('{"__proto__": true}'),
        },
      }),
    ).rejects.toThrow(ValidationError);

    // Reset single theme customization
    const resetOne = await cms.updateSiteTheme({
      themeId: 'editorial-paper',
      resetCustomization: true,
    });
    expect(resetOne.customizationsByTheme['editorial-paper']).toBeUndefined();
    expect(resetOne.customizationsByTheme['saas-obsidian']?.accent).toBe('#818cf8');

    // Reset all
    const resetAll = await cms.updateSiteTheme({ resetAll: true });
    expect(resetAll.activeThemeId).toBe('editorial-paper');
    expect(resetAll.customizationsByTheme).toEqual({});

    // Audit trail recorded
    const logs = await cms.find('audit_logs', { limit: 10 }, { req });
    expect(logs.docs.some((d) => d.action === 'site_theme_change')).toBe(true);

    // Preset export & import round-trip
    await cms.updateSiteTheme({
      activeThemeId: 'swiss-studio',
      customization: { accent: '#000000', radius: 0 },
    });
    const preset = await cms.exportSiteThemePreset('swiss-studio');
    expect(preset.version).toBe(1);
    expect(preset.themeId).toBe('swiss-studio');
    expect(preset.customization.accent).toBe('#000000');

    await cms.updateSiteTheme({ resetAll: true });
    const imported = await cms.importSiteThemePreset(preset, req);
    expect(imported.activeThemeId).toBe('swiss-studio');
    expect(imported.customizationsByTheme['swiss-studio']?.accent).toBe('#000000');

    await expect(
      cms.importSiteThemePreset({ themeId: 'ghost-theme', customization: {} }),
    ).rejects.toThrow(ValidationError);
  });

  it('documents /site-themes endpoints in OpenAPI 3.1 spec', () => {
    const resolved = resolveConfig({ db: new MemoryDatabaseAdapter() });
    const spec = generateOpenApiSpec(resolved);
    const paths = spec.paths as Record<string, unknown>;
    expect(paths['/site-themes']).toBeDefined();
    expect(paths['/site-themes/import']).toBeDefined();
  });

  it('adapts neutral surface tokens when colorMode overrides a theme polarity', () => {
    const swiss = DEFAULT_SITE_THEMES.find((t) => t.id === 'swiss-studio')!;
    const darkFromLight = resolveSiteTheme(swiss, {
      colorMode: 'dark',
      canvas: '#FFFBF2',
      surface: '#FEF3C7',
      accent: '#C2185B',
    });
    expect(darkFromLight.layout.colorMode).toBe('dark');
    expect(darkFromLight.tokens.canvas).toBe('#0c0c0e');
    expect(darkFromLight.tokens.surface).toBe('#161619');
    expect(darkFromLight.tokens.ink).toBe('#f5f5f5');
    expect(darkFromLight.tokens.accent).toBe('#C2185B');

    const explicitDarkCanvas = resolveSiteTheme(swiss, {
      colorMode: 'dark',
      canvas: '#120b1f',
    });
    expect(explicitDarkCanvas.tokens.canvas).toBe('#120b1f');

    const obsidian = DEFAULT_SITE_THEMES.find((t) => t.id === 'saas-obsidian')!;
    const lightFromDark = resolveSiteTheme(obsidian, {
      colorMode: 'light',
      canvas: '#090b10',
    });
    expect(lightFromDark.layout.colorMode).toBe('light');
    expect(lightFromDark.tokens.canvas).toBe('#f8fafc');
    expect(lightFromDark.tokens.surface).toBe('#ffffff');
    expect(lightFromDark.tokens.ink).toBe('#0f172a');
  });
});
