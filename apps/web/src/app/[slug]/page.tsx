import { resolveSiteThemeForRequest } from '@rvcms/next/themes';
import type { Metadata } from 'next';
import { cookies, draftMode } from 'next/headers';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { getCMS } from '@/cms/rvcms.config';
import { BlockRenderer } from '@/components/block-renderer';
import { JsonLd } from '@/components/json-ld';
import { SiteShell } from '@/components/site-shell';
import { TipTapRenderer } from '@/components/tiptap-renderer';
import {
  buildFaqJsonLd,
  buildPageMetadata,
  resolveMediaUrl,
  safeHex,
} from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { lang } = await searchParams;
  const activeLocale = lang === 'id' ? 'id' : 'en';
  const decodedSlug = decodeURIComponent(slug);
  const cms = await getCMS();
  const pagesCol = cms.config.collectionMap.get('pages');
  if (!pagesCol || !pagesCol.fields.some((f) => f.localized)) {
    await cms.refreshDynamicContentTypes().catch(() => {});
  }
  if (!cms.config.collectionMap.has('pages')) {
    return { title: 'Not Found' };
  }
  const [settings, pageRes] = await Promise.all([
    cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
      locale: activeLocale,
    }),
    cms
      .find(
        'pages',
        {
          where: { slug: { equals: decodedSlug } },
          status: 'published',
          limit: 1,
          locale: activeLocale,
        },
        { req: { user: null } },
      )
      .catch(() => null),
  ]);
  const pageDoc = pageRes?.docs[0];
  if (!pageDoc) {
    return { title: 'Not Found' };
  }
  const siteName =
    typeof settings.siteName === 'string' && settings.siteName.trim()
      ? settings.siteName.trim()
      : 'rvcms Studio';
  const title = String(pageDoc.title ?? siteName);
  const metaTitle =
    typeof pageDoc.metaTitle === 'string' && pageDoc.metaTitle.trim()
      ? pageDoc.metaTitle.trim()
      : `${title} — ${siteName}`;
  const description =
    typeof pageDoc.metaDescription === 'string' && pageDoc.metaDescription.trim()
      ? pageDoc.metaDescription.trim()
      : typeof pageDoc.excerpt === 'string' && pageDoc.excerpt.trim()
        ? pageDoc.excerpt.trim()
        : typeof settings.tagline === 'string'
          ? settings.tagline
          : undefined;

  const [faviconUrl, ogImageUrl, resolvedTheme] = await Promise.all([
    resolveMediaUrl(cms, settings.favicon),
    resolveMediaUrl(cms, pageDoc.ogImage),
    cms.getResolvedSiteTheme(),
  ]);

  return buildPageMetadata({
    title: metaTitle,
    description,
    path: `/${encodeURIComponent(decodedSlug)}`,
    siteName,
    accent: safeHex(resolvedTheme.tokens.accent, '#0f766e'),
    bg: safeHex(resolvedTheme.tokens.canvas, '#f6f1e9'),
    badge: `/${decodedSlug}`,
    imageUrl: ogImageUrl,
    faviconUrl,
    noIndex: Boolean(pageDoc.noIndex),
    type: 'website',
  });
}

export default async function DynamicRootPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string; rvcms_visual?: string; rvcms_theme?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { lang, rvcms_visual, rvcms_theme } = sp;
  const activeLocale = lang === 'id' ? 'id' : 'en';
  const decodedSlug = decodeURIComponent(slug);
  const { isEnabled: isDraftPreview } = await draftMode();
  const cms = await getCMS();
  const pagesCol = cms.config.collectionMap.get('pages');
  if (!pagesCol || !pagesCol.fields.some((f) => f.localized)) {
    await cms.refreshDynamicContentTypes().catch(() => {});
  }
  if (!cms.config.collectionMap.has('pages')) {
    notFound();
  }

  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get(cms.config.auth.cookieName)?.value ?? null;
  const reqCtx = await cms.auth.resolveRequestContext({ sessionToken });

  const [settings, pageRes, frontendMenus] = await Promise.all([
    cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
      locale: activeLocale,
    }),
    cms.find(
      'pages',
      {
        where: { slug: { equals: decodedSlug } },
        status: isDraftPreview ? 'all' : 'published',
        limit: 1,
        locale: activeLocale,
      },
      { req: { user: reqCtx.user, overrideAccess: isDraftPreview } },
    ),
    cms.getAccessibleMenus({ location: 'frontend', req: reqCtx }),
  ]);

  const pageDoc = pageRes.docs[0];
  if (!pageDoc) {
    notFound();
  }

  const siteTheme = await resolveSiteThemeForRequest(cms, {
    searchParams: sp,
    cookieHeader: cookieStore.toString(),
    pageThemeOverride:
      typeof pageDoc.themeOverride === 'string'
        ? pageDoc.themeOverride
        : undefined,
  });

  const configuredHomeSlug =
    typeof settings.homePageSlug === 'string' && settings.homePageSlug.trim()
      ? settings.homePageSlug.trim().toLowerCase()
      : 'home';
  if (!isDraftPreview && decodedSlug.trim().toLowerCase() === configuredHomeSlug) {
    if (rvcms_visual === '1' || rvcms_theme) {
      const qs = new URLSearchParams();
      if (lang) qs.set('lang', lang);
      if (rvcms_visual === '1') qs.set('rvcms_visual', '1');
      if (rvcms_theme) qs.set('rvcms_theme', rvcms_theme);
      redirect(`/?${qs.toString()}`);
    }
    permanentRedirect(lang ? `/?lang=${encodeURIComponent(lang)}` : '/');
  }

  const sections = Array.isArray(pageDoc.sections)
    ? (pageDoc.sections as Array<{ blockType?: string; [k: string]: unknown }>)
    : [];
  const needsPosts = sections.some((s) => s.blockType === 'posts');
  const postsRes = needsPosts
    ? await cms
        .find(
          'posts',
          {
            status: 'published',
            sort: '-createdAt',
            limit: 12,
            populate: ['coverImage', 'category'],
            locale: activeLocale,
          },
          { req: { user: null } },
        )
        .catch(() => null)
    : null;

  const navbarMenu = frontendMenus[0];
  const canEdit =
    reqCtx.user?.role === 'admin' || reqCtx.user?.role === 'editor';

  const faqJsonLd = buildFaqJsonLd(sections);
  const logoUrl = await resolveMediaUrl(cms, settings.siteLogo);

  return (
    <SiteShell
      settings={settings}
      siteTheme={siteTheme}
      logoUrl={logoUrl}
      menuItems={navbarMenu?.items ?? []}
      activeLocale={activeLocale}
      currentPath={`/${encodeURIComponent(decodedSlug)}`}
      headerMode={pageDoc.headerMode}
      showFooter={pageDoc.showFooter !== false}
      isDraftPreview={isDraftPreview}
      draftStatus={String(pageDoc.status ?? 'draft')}
      draftLabel="page"
      editHref={
        canEdit
          ? `/admin/collections/pages/${encodeURIComponent(pageDoc.id)}`
          : null
      }
      editLabel={activeLocale === 'id' ? 'Edit Halaman' : 'Edit Page'}
    >
      <JsonLd data={faqJsonLd} />
      {sections.length > 0 ? (
        <BlockRenderer
          blocks={sections}
          posts={postsRes?.docs ?? []}
          activeLocale={activeLocale}
          siteTheme={siteTheme}
        />
      ) : (
        <article className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-8">
          <h1 className="rvcms-display text-4xl font-normal tracking-tight">
            {String(pageDoc.heroTitle ?? pageDoc.title ?? '')}
          </h1>
          {typeof pageDoc.heroSubtitle === 'string' &&
            pageDoc.heroSubtitle.trim() && (
              <p className="text-lg text-[var(--pub-muted)]">{pageDoc.heroSubtitle}</p>
            )}
          {pageDoc.body ? <TipTapRenderer doc={pageDoc.body} /> : null}
        </article>
      )}
    </SiteShell>
  );
}
