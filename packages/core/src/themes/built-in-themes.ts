import type { RVCMSSiteTheme } from '../types/site-theme.js';
import { defineTheme } from './define-theme.js';

export function editorialPaperTheme(): RVCMSSiteTheme {
  return defineTheme({
    id: 'editorial-paper',
    name: 'Editorial Paper',
    description:
      'Warm paper canvas with Instrument Serif display typography, subtle dot-matrix hero aura, and high-contrast obsidian accents.',
    category: 'editorial',
    version: '1.0.0',
    author: 'rvcms',
    tags: ['editorial', 'serif', 'warm', 'studio'],
    tokens: {
      canvas: '#f6f1e9',
      surface: '#fdfaf5',
      surfaceAlt: '#efe8db',
      ink: '#181512',
      muted: '#57534e',
      subtle: '#78716c',
      border: '#dfd7c9',
      accent: '#0f766e',
      accentInk: '#ffffff',
      radius: 16,
      maxWidth: 1120,
    },
    layout: {
      colorMode: 'auto',
      fontPairing: 'editorial',
      headerStyle: 'sticky',
      heroStyle: 'editorial-grid',
      cardStyle: 'elevated',
      footerStyle: 'minimal',
      sectionLayout: 'classic-grid',
    },
    settings: [
      {
        key: 'showHeroMeta',
        label: 'Show Hero Metadata Strip',
        type: 'boolean',
        defaultValue: true,
        description: 'Display the subtle monospace metadata footer inside hero sections.',
      },
      {
        key: 'showEyebrowLines',
        label: 'Show Eyebrow Hairlines',
        type: 'boolean',
        defaultValue: true,
        description: 'Render flanking horizontal rules beside section eyebrow labels.',
      },
    ],
    preview: {
      badge: 'Editorial Studio',
      headline: 'Warm paper & refined serif craft.',
      accentGradient: 'linear-gradient(135deg, #0f766e 0%, #14b8a6 100%)',
    },
  });
}

export function saasObsidianTheme(): RVCMSSiteTheme {
  return defineTheme({
    id: 'saas-obsidian',
    name: 'SaaS Obsidian',
    description:
      'Dark-first product theme featuring atmospheric radial glow, translucent glass cards, and crisp geometric typography.',
    category: 'saas',
    version: '1.0.0',
    author: 'rvcms',
    tags: ['dark', 'saas', 'glass', 'startup'],
    tokens: {
      canvas: '#090b10',
      surface: '#111521',
      surfaceAlt: '#181e2e',
      ink: '#f3f5f9',
      muted: '#a3aec2',
      subtle: '#738099',
      border: '#252d40',
      accent: '#38bdf8',
      accentInk: '#04111d',
      radius: 14,
      maxWidth: 1160,
    },
    layout: {
      colorMode: 'dark',
      fontPairing: 'modern',
      headerStyle: 'floating',
      heroStyle: 'spotlight-dark',
      cardStyle: 'glass',
      footerStyle: 'columns',
      sectionLayout: 'bento',
    },
    settings: [
      {
        key: 'showGlowBackdrop',
        label: 'Show Ambient Glow Backdrop',
        type: 'boolean',
        defaultValue: true,
      },
      {
        key: 'compactNav',
        label: 'Compact Navigation Bar',
        type: 'boolean',
        defaultValue: false,
      },
    ],
    preview: {
      badge: 'Dark SaaS',
      headline: 'Ship software at lightspeed.',
      accentGradient: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)',
    },
  });
}

export function boutiqueCommerceTheme(): RVCMSSiteTheme {
  return defineTheme({
    id: 'boutique-commerce',
    name: 'Boutique Commerce',
    description:
      'Clean visual-first storefront aesthetic with warm terracotta accents, centered brand navigation, and sharp editorial framing.',
    category: 'commerce',
    version: '1.0.0',
    author: 'rvcms',
    tags: ['commerce', 'brand', 'lookbook', 'fashion'],
    tokens: {
      canvas: '#faf8f5',
      surface: '#ffffff',
      surfaceAlt: '#f2ede6',
      ink: '#1c1917',
      muted: '#57534e',
      subtle: '#78716c',
      border: '#e7e0d6',
      accent: '#9a3412',
      accentInk: '#ffffff',
      radius: 4,
      maxWidth: 1200,
    },
    layout: {
      colorMode: 'light',
      fontPairing: 'editorial',
      headerStyle: 'centered',
      heroStyle: 'split-showcase',
      cardStyle: 'bordered',
      footerStyle: 'columns',
      sectionLayout: 'editorial-rows',
    },
    settings: [
      {
        key: 'announcementBar',
        label: 'Announcement Bar Text',
        type: 'text',
        defaultValue: '',
        description: 'Optional slim announcement line rendered above the header.',
      },
      {
        key: 'uppercaseButtons',
        label: 'Uppercase CTA Buttons',
        type: 'boolean',
        defaultValue: true,
      },
    ],
    preview: {
      badge: 'Boutique Brand',
      headline: 'Crafted staples for everyday life.',
      accentGradient: 'linear-gradient(135deg, #9a3412 0%, #d97706 100%)',
    },
  });
}

export function swissStudioTheme(): RVCMSSiteTheme {
  return defineTheme({
    id: 'swiss-studio',
    name: 'Swiss Studio',
    description:
      'Bold architectural grid with zero border radius, crisp ink rules, monospace accents, and high-impact crimson highlights.',
    category: 'creative',
    version: '1.0.0',
    author: 'rvcms',
    tags: ['agency', 'portfolio', 'brutalist', 'swiss'],
    tokens: {
      canvas: '#f4f4f0',
      surface: '#ffffff',
      surfaceAlt: '#eaeae2',
      ink: '#111111',
      muted: '#404040',
      subtle: '#666666',
      border: '#141414',
      accent: '#e11d48',
      accentInk: '#ffffff',
      radius: 0,
      maxWidth: 1200,
    },
    layout: {
      colorMode: 'light',
      fontPairing: 'technical',
      headerStyle: 'swiss-bar',
      heroStyle: 'bold-brutalist',
      cardStyle: 'sharp',
      footerStyle: 'minimal',
      sectionLayout: 'swiss-grid',
    },
    settings: [
      {
        key: 'gridOverlay',
        label: 'Show Structural Grid Lines',
        type: 'boolean',
        defaultValue: true,
      },
    ],
    preview: {
      badge: 'Swiss Grid',
      headline: 'FORM FOLLOWS CLARITY.',
      accentGradient: 'linear-gradient(135deg, #e11d48 0%, #111111 100%)',
    },
  });
}

export function cleanCorporateTheme(): RVCMSSiteTheme {
  return defineTheme({
    id: 'clean-corporate',
    name: 'Clean Corporate',
    description:
      'Crisp slate-and-blue enterprise aesthetic built for company profiles, SaaS marketing sites, and B2B documentation.',
    category: 'corporate',
    version: '1.0.0',
    author: 'rvcms',
    tags: ['enterprise', 'clean', 'blue', 'b2b'],
    tokens: {
      canvas: '#f8fafc',
      surface: '#ffffff',
      surfaceAlt: '#f1f5f9',
      ink: '#0f172a',
      muted: '#475569',
      subtle: '#64748b',
      border: '#e2e8f0',
      accent: '#1d4ed8',
      accentInk: '#ffffff',
      radius: 10,
      maxWidth: 1120,
    },
    layout: {
      colorMode: 'light',
      fontPairing: 'modern',
      headerStyle: 'sticky',
      heroStyle: 'clean-centered',
      cardStyle: 'bordered',
      footerStyle: 'columns',
      sectionLayout: 'corporate-split',
    },
    settings: [
      {
        key: 'showTrustStrip',
        label: 'Show Trust Strip Under Hero',
        type: 'boolean',
        defaultValue: true,
      },
    ],
    preview: {
      badge: 'Enterprise',
      headline: 'Trusted infrastructure for modern teams.',
      accentGradient: 'linear-gradient(135deg, #1d4ed8 0%, #0ea5e9 100%)',
    },
  });
}

export function minimalWriterTheme(): RVCMSSiteTheme {
  return defineTheme({
    id: 'minimal-writer',
    name: 'Minimal Writer',
    description:
      'Distraction-free publication layout tailored for essays, changelogs, and long-form newsletters with generous reading rhythm.',
    category: 'blog',
    version: '1.0.0',
    author: 'rvcms',
    tags: ['blog', 'minimal', 'newsletter', 'reading'],
    tokens: {
      canvas: '#fffefb',
      surface: '#faf8f4',
      surfaceAlt: '#f3efe7',
      ink: '#1f1d1a',
      muted: '#57524b',
      subtle: '#80796f',
      border: '#e8e3d9',
      accent: '#3f6212',
      accentInk: '#ffffff',
      radius: 8,
      maxWidth: 820,
    },
    layout: {
      colorMode: 'auto',
      fontPairing: 'classic',
      headerStyle: 'minimal',
      heroStyle: 'minimal-prose',
      cardStyle: 'minimal',
      footerStyle: 'centered',
      sectionLayout: 'single-column',
    },
    settings: [
      {
        key: 'readingWidth',
        label: 'Reading Column Width',
        type: 'select',
        defaultValue: 'comfortable',
        options: [
          { label: 'Narrow (640px)', value: 'narrow' },
          { label: 'Comfortable (760px)', value: 'comfortable' },
          { label: 'Wide (920px)', value: 'wide' },
        ],
      },
    ],
    preview: {
      badge: 'Publication',
      headline: 'Ideas, written calmly and clearly.',
      accentGradient: 'linear-gradient(135deg, #3f6212 0%, #65a30d 100%)',
    },
  });
}

export const DEFAULT_SITE_THEMES: RVCMSSiteTheme[] = [
  editorialPaperTheme(),
  saasObsidianTheme(),
  boutiqueCommerceTheme(),
  swissStudioTheme(),
  cleanCorporateTheme(),
  minimalWriterTheme(),
];
