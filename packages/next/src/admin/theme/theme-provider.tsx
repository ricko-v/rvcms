'use client';

import { StyleProvider } from '@ant-design/cssinjs';
import type {
  AdminThemeAlgorithm,
  AdminThemeConfig,
  AdminThemeCustomization,
  AdminThemePreset,
} from '@rvcms/core';
import { App, ConfigProvider, theme as antdTheme, type ThemeConfig } from 'antd';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export const THEME_COOKIE_NAME = 'rvcms_theme';

export interface UpdateAppearanceInput {
  theme?: string;
  customization?: AdminThemeCustomization;
  resetCustomization?: boolean;
}

export interface RVCMSThemeContextValue {
  themeKey: string;
  preset: AdminThemePreset;
  presets: Record<string, AdminThemePreset>;
  allowUserSwitch: boolean;
  isDark: boolean;
  savingTheme: boolean;
  customization: AdminThemeCustomization;
  effectiveCustomization: AdminThemeCustomization;
  setPreviewCustomization: (next: AdminThemeCustomization | null) => void;
  setThemeKey: (key: string) => Promise<void>;
  saveAppearance: (input: UpdateAppearanceInput) => Promise<void>;
}

const DEFAULT_FALLBACK_THEME: AdminThemeConfig = {
  defaultTheme: 'light',
  allowUserSwitch: true,
  presets: {
    light: {
      label: 'Studio Light',
      algorithms: ['light'],
      token: {
        colorPrimary: '#0f766e',
        colorBgLayout: '#f4f6f5',
        colorBgContainer: '#ffffff',
        borderRadius: 8,
      },
    },
    dark: {
      label: 'Obsidian Dark',
      algorithms: ['dark'],
      token: {
        colorPrimary: '#2dd4bf',
        colorBgLayout: '#0b0e11',
        colorBgContainer: '#12161c',
        colorBgElevated: '#181d25',
        borderRadius: 8,
      },
    },
    compact: {
      label: 'Studio Compact',
      algorithms: ['light', 'compact'],
      token: {
        colorPrimary: '#0f766e',
        borderRadius: 6,
      },
    },
    editorial: {
      label: 'Warm Paper',
      algorithms: ['light'],
      token: {
        colorPrimary: '#c2410c',
        colorBgLayout: '#f6f1e9',
        colorBgContainer: '#fdfaf5',
        colorBgElevated: '#fdfaf5',
        colorBorder: '#e2d9cb',
        colorBorderSecondary: '#ebe4d8',
        borderRadius: 6,
      },
    },
  },
};

const RVCMSThemeContext = createContext<RVCMSThemeContextValue>({
  themeKey: 'light',
  preset: DEFAULT_FALLBACK_THEME.presets.light!,
  presets: DEFAULT_FALLBACK_THEME.presets,
  allowUserSwitch: true,
  isDark: false,
  savingTheme: false,
  customization: {},
  effectiveCustomization: {},
  setPreviewCustomization: () => {},
  setThemeKey: async () => {},
  saveAppearance: async () => {},
});

function resolveAlgorithms(algorithms: AdminThemeAlgorithm[]) {
  const mapped = algorithms.map((alg) => {
    switch (alg) {
      case 'dark':
        return antdTheme.darkAlgorithm;
      case 'compact':
        return antdTheme.compactAlgorithm;
      case 'light':
      default:
        return antdTheme.defaultAlgorithm;
    }
  });
  return mapped.length > 0 ? mapped : [antdTheme.defaultAlgorithm];
}

export interface RVCMSThemeProviderProps {
  themeConfig?: AdminThemeConfig;
  initialTheme?: string;
  customization?: AdminThemeCustomization;
  onThemeChange?: (nextKey: string) => Promise<void> | void;
  onAppearanceChange?: (input: UpdateAppearanceInput) => Promise<void> | void;
  children: ReactNode;
}

export function RVCMSThemeProvider({
  themeConfig,
  initialTheme,
  customization,
  onThemeChange,
  onAppearanceChange,
  children,
}: RVCMSThemeProviderProps) {
  const config = themeConfig ?? DEFAULT_FALLBACK_THEME;
  const presets = config.presets;
  const preferredKey =
    (themeConfig && presets[themeConfig.defaultTheme]
      ? themeConfig.defaultTheme
      : undefined) ??
    (initialTheme && presets[initialTheme] ? initialTheme : undefined) ??
    Object.keys(presets)[0] ??
    'light';

  const [themeKey, setThemeKeyState] = useState<string>(preferredKey);
  const [savingTheme, setSavingTheme] = useState(false);
  const [previewCustomization, setPreviewCustomization] =
    useState<AdminThemeCustomization | null>(null);

  const savedCustomization = useMemo<AdminThemeCustomization>(
    () => customization ?? {},
    [customization],
  );
  const effectiveCustomization = useMemo<AdminThemeCustomization>(
    () => previewCustomization ?? savedCustomization,
    [previewCustomization, savedCustomization],
  );

  useEffect(() => {
    setThemeKeyState(preferredKey);
  }, [preferredKey]);

  const setThemeKey = useCallback(
    async (nextKey: string) => {
      if (!presets[nextKey] || nextKey === themeKey) return;
      const previousKey = themeKey;
      setThemeKeyState(nextKey);
      if (onAppearanceChange) {
        setSavingTheme(true);
        try {
          await onAppearanceChange({ theme: nextKey });
        } catch (error) {
          setThemeKeyState(previousKey);
          throw error;
        } finally {
          setSavingTheme(false);
        }
      } else if (onThemeChange) {
        setSavingTheme(true);
        try {
          await onThemeChange(nextKey);
        } catch (error) {
          setThemeKeyState(previousKey);
          throw error;
        } finally {
          setSavingTheme(false);
        }
      }
    },
    [onAppearanceChange, onThemeChange, presets, themeKey],
  );

  const saveAppearance = useCallback(
    async (input: UpdateAppearanceInput) => {
      const previousKey = themeKey;
      if (input.theme && presets[input.theme]) {
        setThemeKeyState(input.theme);
      }
      if (onAppearanceChange) {
        setSavingTheme(true);
        try {
          await onAppearanceChange(input);
          setPreviewCustomization(null);
        } catch (error) {
          setThemeKeyState(previousKey);
          throw error;
        } finally {
          setSavingTheme(false);
        }
      } else {
        setPreviewCustomization(null);
      }
    },
    [onAppearanceChange, presets, themeKey],
  );

  const activePreset: AdminThemePreset =
    presets[themeKey] ??
    DEFAULT_FALLBACK_THEME.presets.light!;
  const isDark = activePreset.algorithms.includes('dark');

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.rvcmsTheme = themeKey;
      document.documentElement.dataset.rvcmsColorMode = isDark ? 'dark' : 'light';
    }
  }, [isDark, themeKey]);

  const antdConfig = useMemo<ThemeConfig>(() => {
    const baseTokens: Record<string, string | number | boolean> = {
      fontFamily:
        'var(--font-rvcms-sans), ui-sans-serif, system-ui, -apple-system, sans-serif',
      fontFamilyCode:
        'var(--font-rvcms-mono), ui-monospace, SFMono-Regular, Menlo, monospace',
      borderRadius: 8,
      ...(isDark
        ? {
            colorBgLayout: '#0b0e11',
            colorBgContainer: '#12161c',
            colorBgElevated: '#181d25',
            colorBorder: '#262d38',
            colorBorderSecondary: '#1e242d',
          }
        : {
            colorBgLayout: '#f4f6f5',
            colorBgContainer: '#ffffff',
            colorBgElevated: '#ffffff',
            colorBorder: '#dde2e0',
            colorBorderSecondary: '#ebeeec',
          }),
    };

    const customTokens: Record<string, string | number | boolean> = {};
    if (effectiveCustomization.primaryColor) {
      customTokens.colorPrimary = effectiveCustomization.primaryColor;
    }
    if (typeof effectiveCustomization.borderRadius === 'number') {
      customTokens.borderRadius = effectiveCustomization.borderRadius;
    }

    const baseComponents = (activePreset.components ?? {}) as Record<
      string,
      Record<string, unknown>
    >;
    const presetContainerBg =
      typeof activePreset.token?.colorBgContainer === 'string'
        ? activePreset.token.colorBgContainer
        : undefined;
    const layoutOverrides: Record<string, unknown> = {
      headerBg:
        effectiveCustomization.headerBg ||
        presetContainerBg ||
        (isDark ? '#12161c' : '#ffffff'),
      siderBg:
        effectiveCustomization.siderBg ||
        (isDark ? '#0e1217' : presetContainerBg || '#ffffff'),
      ...(baseComponents.Layout ?? {}),
    };
    if (effectiveCustomization.headerBg) {
      layoutOverrides.headerBg = effectiveCustomization.headerBg;
    }
    if (effectiveCustomization.siderBg) {
      layoutOverrides.siderBg = effectiveCustomization.siderBg;
    }

    return {
      cssVar: { key: 'rvcms' },
      hashed: false,
      algorithm: resolveAlgorithms(activePreset.algorithms),
      token: {
        ...baseTokens,
        ...(activePreset.token ?? {}),
        ...customTokens,
      },
      components: {
        ...baseComponents,
        Layout: layoutOverrides,
        Menu: {
          itemBorderRadius: 8,
          itemMarginInline: 8,
          ...(baseComponents.Menu ?? {}),
        },
        Card: {
          paddingLG: 20,
          ...(baseComponents.Card ?? {}),
        },
      },
    };
  }, [activePreset, effectiveCustomization, isDark]);

  const ctxValue = useMemo<RVCMSThemeContextValue>(
    () => ({
      themeKey,
      preset: activePreset,
      presets,
      allowUserSwitch: config.allowUserSwitch,
      isDark,
      savingTheme,
      customization: savedCustomization,
      effectiveCustomization,
      setPreviewCustomization,
      setThemeKey,
      saveAppearance,
    }),
    [
      activePreset,
      config.allowUserSwitch,
      effectiveCustomization,
      isDark,
      presets,
      saveAppearance,
      savedCustomization,
      savingTheme,
      setThemeKey,
      themeKey,
    ],
  );

  return (
    <RVCMSThemeContext.Provider value={ctxValue}>
      <StyleProvider layer>
        <ConfigProvider theme={antdConfig}>
          <App>{children}</App>
        </ConfigProvider>
      </StyleProvider>
    </RVCMSThemeContext.Provider>
  );
}

export function useRVCMSTheme(): RVCMSThemeContextValue {
  return useContext(RVCMSThemeContext);
}
