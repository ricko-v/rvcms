import type { RVCMS } from '@rvcms/core';
import type { Metadata } from 'next';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

export async function resolveMediaUrl(
  cms: RVCMS,
  mediaRef: unknown,
): Promise<string | null> {
  if (!mediaRef) return null;
  if (typeof mediaRef === 'object' && !Array.isArray(mediaRef)) {
    const url = (mediaRef as { url?: unknown }).url;
    return typeof url === 'string' && url.trim() ? url.trim() : null;
  }
  if (typeof mediaRef === 'string') {
    const trimmed = mediaRef.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    const doc = await cms.db.findById('media', trimmed).catch(() => null);
    if (doc && typeof doc.url === 'string' && doc.url.trim()) {
      return doc.url.trim();
    }
  }
  return null;
}

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function safeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && HEX_COLOR_RE.test(val.trim())
    ? val.trim()
    : fallback;
}

export function absolutizeUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const base = getSiteUrl();
  const normalized = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${normalized}`;
}

export function buildOgImageUrl(params: {
  title: string;
  subtitle?: string;
  site?: string;
  badge?: string;
  accent?: string;
  bg?: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('title', params.title);
  if (params.subtitle) qs.set('subtitle', params.subtitle);
  if (params.site) qs.set('site', params.site);
  if (params.badge) qs.set('badge', params.badge);
  if (params.accent) qs.set('accent', params.accent);
  if (params.bg) qs.set('bg', params.bg);
  return `${getSiteUrl()}/api/og?${qs.toString()}`;
}

export function buildPageMetadata(input: {
  title: string;
  description?: string;
  path: string;
  siteName: string;
  accent?: string;
  bg?: string;
  badge?: string;
  imageUrl?: string | null;
  faviconUrl?: string | null;
  noIndex?: boolean;
  type?: 'website' | 'article';
}): Metadata {
  const canonicalUrl = absolutizeUrl(input.path);
  const ogImage = input.imageUrl?.trim()
    ? absolutizeUrl(input.imageUrl.trim())
    : buildOgImageUrl({
        title: input.title,
        subtitle: input.description,
        site: input.siteName,
        badge: input.badge,
        accent: input.accent,
        bg: input.bg,
      });

  return {
    title: input.title,
    description: input.description,
    ...(input.noIndex ? { robots: { index: false, follow: false } } : {}),
    ...(input.faviconUrl?.trim()
      ? { icons: { icon: absolutizeUrl(input.faviconUrl.trim()) } }
      : {}),
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: input.title,
      description: input.description,
      url: canonicalUrl,
      siteName: input.siteName,
      type: input.type ?? 'website',
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: input.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: input.title,
      description: input.description,
      images: [ogImage],
    },
  };
}

export function buildFaqJsonLd(
  blocks: Array<{ blockType?: string; [k: string]: unknown }>,
): Record<string, unknown> | null {
  const entities: Array<Record<string, unknown>> = [];
  for (const block of blocks) {
    if (block.blockType !== 'faq' || !Array.isArray(block.items)) continue;
    for (const raw of block.items) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const question =
        typeof item.question === 'string' ? item.question.trim() : '';
      const answer = typeof item.answer === 'string' ? item.answer.trim() : '';
      if (!question || !answer) continue;
      entities.push({
        '@type': 'Question',
        name: question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: answer,
        },
      });
    }
  }
  if (entities.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entities,
  };
}

export function buildWebsiteJsonLd(input: {
  siteName: string;
  description?: string;
  siteUrl?: string;
}): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: input.siteName,
    url: input.siteUrl ?? getSiteUrl(),
    ...(input.description ? { description: input.description } : {}),
  };
}

export function buildArticleJsonLd(input: {
  title: string;
  description?: string;
  url: string;
  imageUrl?: string | null;
  publishedAt?: string | null;
  updatedAt?: string | null;
  siteName: string;
}): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: input.title,
    url: input.url,
    ...(input.description ? { description: input.description } : {}),
    ...(input.imageUrl ? { image: [absolutizeUrl(input.imageUrl)] } : {}),
    ...(input.publishedAt ? { datePublished: input.publishedAt } : {}),
    ...(input.updatedAt ? { dateModified: input.updatedAt } : {}),
    publisher: {
      '@type': 'Organization',
      name: input.siteName,
    },
  };
}
