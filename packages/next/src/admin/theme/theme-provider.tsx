'use client';

import { StyleProvider } from '@ant-design/cssinjs';
import type {
  AdminThemeAlgorithm,
  AdminThemeConfig,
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

export interface RVCMSThemeContextValue {
  themeKey: string;
  preset: AdminThemePreset;
  presets: Record<string, AdminThemePreset>;
  allowUserSwitch: boolean;
  isDark: boolean;
  savingTheme: boolean;
  setThemeKey: (key: string) => Promise<void>;
}

const DEFAULT_FALLBACK_THEME: AdminThemeConfig = {
  defaultTheme: 'light',
  allowUserSwitch: true,
  presets: {
    light: {
      label: 'Light',
      algorithms: ['light'],
      token: {
        colorPrimary: '#0f766e',
        borderRadius: 8,
      },
    },
    dark: {
      label: 'Dark',
      algorithms: ['dark'],
      token: {
        colorPrimary: '#2dd4bf',
        borderRadius: 8,
      },
    },
    compact: {
      label: 'Compact',
      algorithms: ['light', 'compact'],
      token: {
        colorPrimary: '#0f766e',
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
  setThemeKey: async () => {},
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
  onThemeChange?: (nextKey: string) => Promise<void> | void;
  children: ReactNode;
}

export function RVCMSThemeProvider({
  themeConfig,
  initialTheme,
  onThemeChange,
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

  useEffect(() => {
    setThemeKeyState(preferredKey);
  }, [preferredKey]);

  const setThemeKey = useCallback(
    async (nextKey: string) => {
      if (!presets[nextKey] || nextKey === themeKey) return;
      const previousKey = themeKey;
      setThemeKeyState(nextKey);
      if (onThemeChange) {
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
    [onThemeChange, presets, themeKey],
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

    return {
      cssVar: { key: 'rvcms' },
      hashed: false,
      algorithm: resolveAlgorithms(activePreset.algorithms),
      token: {
        ...baseTokens,
        ...(activePreset.token ?? {}),
      },
      components: {
        Layout: {
          headerBg: isDark ? '#12161c' : '#ffffff',
          siderBg: isDark ? '#0e1217' : '#ffffff',
        },
        Menu: {
          itemBorderRadius: 8,
          itemMarginInline: 8,
        },
        Card: {
          paddingLG: 20,
        },
        ...(activePreset.components ?? {}),
      },
    };
  }, [activePreset, isDark]);

  const ctxValue = useMemo<RVCMSThemeContextValue>(
    () => ({
      themeKey,
      preset: activePreset,
      presets,
      allowUserSwitch: config.allowUserSwitch,
      isDark,
      savingTheme,
      setThemeKey,
    }),
    [
      activePreset,
      config.allowUserSwitch,
      isDark,
      presets,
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
