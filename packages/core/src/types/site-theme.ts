export type SiteThemeCategory =
  | 'editorial'
  | 'saas'
  | 'commerce'
  | 'creative'
  | 'corporate'
  | 'blog'
  | 'custom';

export type SiteThemeColorMode = 'light' | 'dark' | 'auto';

export type SiteThemeFontPairing =
  | 'editorial'
  | 'modern'
  | 'technical'
  | 'classic';

export type SiteThemeHeaderStyle =
  | 'sticky'
  | 'floating'
  | 'centered'
  | 'minimal'
  | 'swiss-bar';

export type SiteThemeSectionLayout =
  | 'classic-grid'
  | 'bento'
  | 'editorial-rows'
  | 'swiss-grid'
  | 'corporate-split'
  | 'single-column';

export type SiteThemeHeroStyle =
  | 'editorial-grid'
  | 'spotlight-dark'
  | 'split-showcase'
  | 'bold-brutalist'
  | 'clean-centered'
  | 'minimal-prose';

export type SiteThemeCardStyle =
  | 'elevated'
  | 'glass'
  | 'sharp'
  | 'bordered'
  | 'minimal';

export type SiteThemeFooterStyle = 'columns' | 'minimal' | 'centered';

export interface SiteThemeTokens {
  canvas: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  muted: string;
  subtle: string;
  border: string;
  accent: string;
  accentInk: string;
  radius: number;
  maxWidth: number;
}

export interface SiteThemeLayout {
  colorMode: SiteThemeColorMode;
  fontPairing: SiteThemeFontPairing;
  headerStyle: SiteThemeHeaderStyle;
  heroStyle: SiteThemeHeroStyle;
  cardStyle: SiteThemeCardStyle;
  footerStyle: SiteThemeFooterStyle;
  sectionLayout?: SiteThemeSectionLayout;
}

export interface ResolvedSiteThemeLayout extends SiteThemeLayout {
  sectionLayout: SiteThemeSectionLayout;
}

export type SiteThemeSettingType =
  | 'text'
  | 'color'
  | 'boolean'
  | 'select'
  | 'number';

export interface SiteThemeSettingOption {
  label: string;
  value: string;
}

export interface SiteThemeSettingField {
  key: string;
  label: string;
  type: SiteThemeSettingType;
  description?: string;
  defaultValue?: string | number | boolean;
  options?: SiteThemeSettingOption[];
  min?: number;
  max?: number;
}

export interface SiteThemePreviewMeta {
  badge?: string;
  headline?: string;
  accentGradient?: string;
}

export interface RVCMSSiteTheme {
  id: string;
  name: string;
  description: string;
  category: SiteThemeCategory;
  version?: string;
  author?: string;
  tags?: string[];
  tokens: SiteThemeTokens;
  layout: SiteThemeLayout;
  settings?: SiteThemeSettingField[];
  preview?: SiteThemePreviewMeta;
}

export interface SiteThemeCustomization {
  accent?: string | null;
  canvas?: string | null;
  surface?: string | null;
  radius?: number | null;
  fontPairing?: SiteThemeFontPairing | null;
  headerStyle?: SiteThemeHeaderStyle | null;
  heroStyle?: SiteThemeHeroStyle | null;
  cardStyle?: SiteThemeCardStyle | null;
  sectionLayout?: SiteThemeSectionLayout | null;
  colorMode?: SiteThemeColorMode | null;
  customSettings?: Record<string, string | number | boolean>;
}

export interface SiteThemeState {
  activeThemeId: string;
  customizationsByTheme: Record<string, SiteThemeCustomization>;
}

export type SiteThemeSummary = RVCMSSiteTheme;

export interface ResolvedSiteTheme {
  id: string;
  name: string;
  description: string;
  category: SiteThemeCategory;
  version?: string;
  author?: string;
  tags: string[];
  tokens: SiteThemeTokens;
  layout: ResolvedSiteThemeLayout;
  settings: SiteThemeSettingField[];
  customValues: Record<string, string | number | boolean>;
  customization: SiteThemeCustomization;
  preview?: SiteThemePreviewMeta;
  isPreview: boolean;
}

export interface SiteThemePresetExport {
  version: 1;
  themeId: string;
  customization: SiteThemeCustomization;
  exportedAt: string;
}
