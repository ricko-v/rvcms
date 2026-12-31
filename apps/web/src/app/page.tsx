import { resolveSiteThemeForRequest } from '@rvcms/next/themes';
import type { Metadata } from 'next';
import { cookies, draftMode } from 'next/headers';
import Link from 'next/link';
import { getCMS } from '@/cms/rvcms.config';
import { BlockRenderer } from '@/components/block-renderer';
import { JsonLd } from '@/components/json-ld';
import { SiteShell } from '@/components/site-shell';
import { TipTapRenderer } from '@/components/tiptap-renderer';
import {
  buildFaqJsonLd,
  buildPageMetadata,
  buildWebsiteJsonLd,
  resolveMediaUrl,
  safeHex,
} from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const { lang } = await searchParams;
  const activeLocale = lang === 'id' ? 'id' : 'en';
  const cms = await getCMS();
  const pagesCol = cms.config.collectionMap.get('pages');
  if (!pagesCol || !pagesCol.fields.some((f) => f.localized)) {
    await cms.refreshDynamicContentTypes().catch(() => {});
  }
  const hasPages = cms.config.collectionMap.has('pages');
  const [settings, pagesRes] = await Promise.all([
    cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
      locale: activeLocale,
    }),
    hasPages
      ? cms
          .find(
            'pages',
            { status: 'published', limit: 20, locale: activeLocale },
            { req: { user: null } },
          )
          .catch(() => null)
      : Promise.resolve(null),
  ]);
  const siteName =
    typeof settings.siteName === 'string' && settings.siteName.trim()
      ? settings.siteName.trim()
      : 'rvcms Studio';
  const tagline =
    typeof settings.tagline === 'string' && settings.tagline.trim()
      ? settings.tagline.trim()
      : 'Database-agnostic, S3-ready headless CMS built with Next.js.';
  const configuredHomeSlug =
    typeof settings.homePageSlug === 'string' && settings.homePageSlug.trim()
      ? settings.homePageSlug.trim().toLowerCase()
      : 'home';
  const homePageDoc = (pagesRes?.docs ?? []).find(
    (p) => String(p.slug ?? '').trim().toLowerCase() === configuredHomeSlug,
  );
  const title =
    typeof homePageDoc?.title === 'string' && homePageDoc.title.trim()
      ? homePageDoc.title.trim()
      : siteName;
  const description =
    typeof homePageDoc?.excerpt === 'string' && homePageDoc.excerpt.trim()
      ? homePageDoc.excerpt.trim()
      : tagline;

  const [faviconUrl, resolvedTheme] = await Promise.all([
    resolveMediaUrl(cms, settings.favicon),
    cms.getResolvedSiteTheme(),
  ]);

  return buildPageMetadata({
    title,
    description,
    path: '/',
    siteName,
    accent: safeHex(resolvedTheme.tokens.accent, '#0f766e'),
    bg: safeHex(resolvedTheme.tokens.canvas, '#f6f1e9'),
    badge: activeLocale.toUpperCase(),
    faviconUrl,
    type: 'website',
  });
}

interface PopulatedMedia {
  url?: string;
  alt?: string;
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; rvcms_theme?: string }>;
}) {
  const sp = await searchParams;
  const { lang } = sp;
  const activeLocale = lang === 'id' ? 'id' : 'en';
  const { isEnabled: isDraftPreview } = await draftMode();
  const cms = await getCMS();
  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get(cms.config.auth.cookieName)?.value ?? null;
  const reqCtx = await cms.auth.resolveRequestContext({ sessionToken });
  const pagesCol = cms.config.collectionMap.get('pages');
  if (!pagesCol || !pagesCol.fields.some((f) => f.localized)) {
    await cms.refreshDynamicContentTypes().catch(() => {});
  }
  const hasPages = cms.config.collectionMap.has('pages');
  const [settings, posts, frontendMenus, pagesRes] = await Promise.all([
    cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
      locale: activeLocale,
    }),
    cms.find(
      'posts',
      {
        status: 'published',
        sort: '-createdAt',
        limit: 12,
        populate: ['coverImage', 'category'],
        locale: activeLocale,
      },
      { req: { user: null } },
    ),
    cms.getAccessibleMenus({ location: 'frontend', req: reqCtx }),
    hasPages
      ? cms
          .find(
            'pages',
            {
              status: isDraftPreview ? 'all' : 'published',
              sort: '-createdAt',
              limit: 20,
              locale: activeLocale,
            },
            { req: { user: null, overrideAccess: isDraftPreview } },
          )
          .catch(() => null)
      : Promise.resolve(null),
  ]);
  const navbarMenu = frontendMenus[0];
  const publishedPages = (pagesRes?.docs ?? []).filter(
    (p) => p.status === 'published' || isDraftPreview,
  );
  const configuredHomeSlug =
    typeof settings.homePageSlug === 'string' && settings.homePageSlug.trim()
      ? settings.homePageSlug.trim().toLowerCase()
      : 'home';
  const homePageDoc = publishedPages.find(
    (p) => String(p.slug ?? '').trim().toLowerCase() === configuredHomeSlug,
  );
  const siteTheme = await resolveSiteThemeForRequest(cms, {
    searchParams: sp,
    cookieHeader: cookieStore.toString(),
    pageThemeOverride:
      typeof homePageDoc?.themeOverride === 'string'
        ? homePageDoc.themeOverride
        : undefined,
  });
  const homeSections = Array.isArray(homePageDoc?.sections)
    ? (homePageDoc.sections as Array<{ blockType?: string; [k: string]: unknown }>)
    : [];
  const canEdit =
    reqCtx.user?.role === 'admin' || reqCtx.user?.role === 'editor';

  const siteName =
    typeof settings.siteName === 'string' ? settings.siteName : 'rvcms Studio';
  const tagline =
    typeof settings.tagline === 'string'
      ? settings.tagline
      : 'Database-agnostic, S3-ready headless CMS built with Next.js, Ant Design, and Tailwind CSS.';

  const logoUrl = await resolveMediaUrl(cms, settings.siteLogo);

  // Fully custom landing page mode when a Page matches site_settings.homePageSlug
  if (homePageDoc) {
    const websiteJsonLd = buildWebsiteJsonLd({
      siteName,
      description:
        typeof homePageDoc.excerpt === 'string' && homePageDoc.excerpt.trim()
          ? homePageDoc.excerpt.trim()
          : tagline,
    });
    const faqJsonLd = buildFaqJsonLd(homeSections);

    return (
      <SiteShell
        settings={settings}
        siteTheme={siteTheme}
        logoUrl={logoUrl}
        menuItems={navbarMenu?.items ?? []}
        activeLocale={activeLocale}
        currentPath="/"
        headerMode={homePageDoc.headerMode}
        showFooter={homePageDoc.showFooter !== false}
        isDraftPreview={isDraftPreview}
        draftStatus={String(homePageDoc.status ?? 'draft')}
        draftLabel="homepage"
        editHref={
          canEdit
            ? `/admin/collections/pages/${encodeURIComponent(homePageDoc.id)}`
            : null
        }
        editLabel={activeLocale === 'id' ? 'Edit Beranda' : 'Edit Homepage'}
      >
        <JsonLd data={websiteJsonLd} />
        <JsonLd data={faqJsonLd} />
        {homeSections.length > 0 ? (
          <BlockRenderer
            blocks={homeSections}
            posts={posts.docs}
            activeLocale={activeLocale}
            siteTheme={siteTheme}
          />
        ) : (
          <article className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-8">
            <h1 className="rvcms-display text-4xl font-normal tracking-tight">
              {String(homePageDoc.heroTitle ?? homePageDoc.title ?? '')}
            </h1>
            {typeof homePageDoc.heroSubtitle === 'string' &&
              homePageDoc.heroSubtitle.trim() && (
                <p className="text-lg text-[var(--pub-muted)]">
                  {homePageDoc.heroSubtitle}
                </p>
              )}
            {homePageDoc.body ? (
              <TipTapRenderer doc={homePageDoc.body} />
            ) : null}
          </article>
        )}
      </SiteShell>
    );
  }

  return (
    <SiteShell
      settings={settings}
      siteTheme={siteTheme}
      logoUrl={logoUrl}
      menuItems={navbarMenu?.items ?? []}
      activeLocale={activeLocale}
      currentPath="/"
      containerClassName="mx-auto max-w-4xl px-6 py-16"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#dfd7c9] pb-8">
        <div>
          <div className="font-mono text-xs uppercase tracking-[0.2em] text-[var(--site-accent,#0f766e)]">
            {cms.db.dialect} · {cms.config.storage?.provider ?? 'local'}
          </div>
          <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight sm:text-5xl">
            {siteName}
          </h1>
          <p className="mt-3 max-w-xl text-base text-[#57534e]">{tagline}</p>
        </div>

        <Link
          href="/admin"
          className="inline-flex items-center rounded-full bg-[var(--site-accent,#0f766e)] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
        >
          Open Admin UI →
        </Link>
      </div>

      {publishedPages.length > 0 && (
        <section className="mt-12">
          <div className="mb-6 flex items-baseline justify-between">
            <h2 className="text-xl font-semibold tracking-tight">
              Published Pages
            </h2>
            <span className="font-mono text-xs text-[#78716c]">
              {publishedPages.length} published
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {publishedPages.map((pg) => {
              const pgSlug = encodeURIComponent(String(pg.slug ?? pg.id));
              const sectionCount = Array.isArray(pg.sections)
                ? pg.sections.length
                : 0;
              return (
                <Link
                  key={pg.id}
                  href={`/${pgSlug}?lang=${activeLocale}`}
                  className="group flex flex-col rounded-xl border border-[#e2d9cb] bg-[#fdfaf5] p-5 transition hover:border-[var(--site-accent,#0f766e)]"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-[#78716c]">
                    <span>/{String(pg.slug ?? '')}</span>
                    {sectionCount > 0 && (
                      <span className="rounded-full bg-[var(--site-accent,#0f766e)]/10 px-2 py-0.5 font-semibold text-[var(--site-accent,#0f766e)]">
                        {sectionCount} block(s)
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-lg font-semibold group-hover:text-[var(--site-accent,#0f766e)]">
                    {String(pg.title ?? 'Untitled')}
                  </h3>
                  {typeof pg.excerpt === 'string' && pg.excerpt.trim() && (
                    <p className="mt-2 line-clamp-2 text-sm text-[#57534e]">
                      {pg.excerpt}
                    </p>
                  )}
                  <div className="mt-auto pt-4 text-xs font-semibold text-[var(--site-accent,#0f766e)]">
                    Open page →
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <div className="mt-8 rounded-xl border border-dashed border-[#d6ccbc] bg-[#fdfaf5]/70 px-5 py-4 text-xs text-[#57534e]">
        Tip: Create a published page with slug{' '}
        <code className="rounded bg-[#ebe4d8] px-1.5 py-0.5 font-mono text-[#1c1917]">
          {configuredHomeSlug}
        </code>{' '}
        (or change <strong>Home Page Slug</strong> in{' '}
        <Link
          href="/admin/globals/site_settings"
          className="font-semibold text-[var(--site-accent,#0f766e)] underline"
        >
          Site Settings
        </Link>
        ) to completely replace this starter homepage.
      </div>

      <section className="mt-12">
        <div className="mb-6 flex items-baseline justify-between">
          <h2 className="text-xl font-semibold tracking-tight">
            Published Posts
          </h2>
          <span className="font-mono text-xs text-[#78716c]">
            {posts.totalDocs} published
          </span>
        </div>

        {posts.docs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d6ccbc] bg-[#fdfaf5] p-10 text-center">
            <p className="text-sm text-[#57534e]">
              No published posts yet. Sign in to{' '}
              <Link
                href="/admin"
                className="font-medium text-[var(--site-accent,#0f766e)] underline"
              >
                /admin
              </Link>{' '}
              to create your first article.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {posts.docs.map((post) => {
              const slug = encodeURIComponent(String(post.slug ?? post.id));
              const cover =
                post.coverImage && typeof post.coverImage === 'object'
                  ? (post.coverImage as PopulatedMedia)
                  : null;
              const category =
                post.category && typeof post.category === 'object'
                  ? (post.category as { name?: string })
                  : null;
              return (
                <Link
                  key={post.id}
                  href={`/posts/${slug}?lang=${activeLocale}`}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#e2d9cb] bg-[#fdfaf5] transition hover:border-[var(--site-accent,#0f766e)]"
                >
                  {cover?.url && (
                    <div className="h-40 w-full overflow-hidden bg-[#ebe4d8]">
                      <img
                        src={cover.url}
                        alt={String(cover.alt ?? post.title ?? '')}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                  )}
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#78716c]">
                      {category?.name && (
                        <span className="rounded-full bg-[var(--site-accent,#0f766e)]/10 px-2 py-0.5 font-semibold text-[var(--site-accent,#0f766e)]">
                          {category.name}
                        </span>
                      )}
                      <span>/{String(post.slug ?? '')}</span>
                    </div>
                    <h3 className="mt-1.5 text-lg font-semibold group-hover:text-[var(--site-accent,#0f766e)]">
                      {String(post.title ?? 'Untitled')}
                    </h3>
                    {typeof post.excerpt === 'string' && (
                      <p className="mt-2 line-clamp-3 text-sm text-[#57534e]">
                        {post.excerpt}
                      </p>
                    )}
                    <div className="mt-auto pt-4 text-xs font-semibold text-[var(--site-accent,#0f766e)]">
                      Read article →
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </SiteShell>
  );
}
