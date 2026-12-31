import { estimateReadingTimeMinutes } from '@rvcms/core';
import { resolveSiteThemeForRequest } from '@rvcms/next/themes';
import type { Metadata } from 'next';
import { cookies, draftMode } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCMS } from '@/cms/rvcms.config';
import { JsonLd } from '@/components/json-ld';
import { SiteShell } from '@/components/site-shell';
import { TipTapRenderer } from '@/components/tiptap-renderer';
import {
  absolutizeUrl,
  buildArticleJsonLd,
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
  const [settings, result] = await Promise.all([
    cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
      locale: activeLocale,
    }),
    cms
      .find(
        'posts',
        {
          where: { slug: { equals: decodedSlug } },
          status: 'published',
          limit: 1,
          populate: ['coverImage', 'category'],
          locale: activeLocale,
        },
        { req: { user: null } },
      )
      .catch(() => null),
  ]);
  const post = result?.docs[0];
  if (!post) {
    return { title: 'Post Not Found' };
  }
  const siteName =
    typeof settings.siteName === 'string' && settings.siteName.trim()
      ? settings.siteName.trim()
      : 'rvcms Studio';
  const cover =
    post.coverImage && typeof post.coverImage === 'object'
      ? (post.coverImage as { url?: string })
      : null;
  const category =
    post.category && typeof post.category === 'object'
      ? (post.category as { name?: string })
      : null;
  const title = String(post.title ?? 'Untitled');
  const metaTitle =
    typeof post.metaTitle === 'string' && post.metaTitle.trim()
      ? post.metaTitle.trim()
      : `${title} — ${siteName}`;
  const description =
    typeof post.metaDescription === 'string' && post.metaDescription.trim()
      ? post.metaDescription.trim()
      : typeof post.excerpt === 'string' && post.excerpt.trim()
        ? post.excerpt.trim()
        : typeof settings.tagline === 'string'
          ? settings.tagline
          : undefined;

  const [faviconUrl, customOgImageUrl, resolvedTheme] = await Promise.all([
    resolveMediaUrl(cms, settings.favicon),
    resolveMediaUrl(cms, post.ogImage),
    cms.getResolvedSiteTheme(),
  ]);

  return buildPageMetadata({
    title: metaTitle,
    description,
    path: `/posts/${encodeURIComponent(decodedSlug)}`,
    siteName,
    accent: safeHex(resolvedTheme.tokens.accent, '#0f766e'),
    bg: safeHex(resolvedTheme.tokens.canvas, '#f6f1e9'),
    badge: category?.name ?? 'Article',
    imageUrl: customOgImageUrl ?? cover?.url ?? null,
    faviconUrl,
    noIndex: Boolean(post.noIndex),
    type: 'article',
  });
}

interface PopulatedMedia {
  url?: string;
  alt?: string;
  caption?: string;
}

interface PopulatedCategory {
  name?: string;
}

export default async function PostDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string; rvcms_theme?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { lang } = sp;
  const activeLocale = lang === 'id' ? 'id' : 'en';
  const decodedSlug = decodeURIComponent(slug);
  const { isEnabled: isDraftPreview } = await draftMode();
  const cms = await getCMS();

  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get(cms.config.auth.cookieName)?.value ?? null;
  const reqCtx = await cms.auth.resolveRequestContext({ sessionToken });

  const [settings, frontendMenus, result, siteTheme] = await Promise.all([
    cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
      locale: activeLocale,
    }),
    cms.getAccessibleMenus({ location: 'frontend', req: reqCtx }),
    cms.find(
      'posts',
      {
        where: { slug: { equals: decodedSlug } },
        status: isDraftPreview ? 'all' : 'published',
        limit: 1,
        populate: ['coverImage', 'category'],
        locale: activeLocale,
      },
      { req: { user: null, overrideAccess: isDraftPreview } },
    ),
    resolveSiteThemeForRequest(cms, {
      searchParams: sp,
      cookieHeader: cookieStore.toString(),
    }),
  ]);

  const post = result.docs[0];
  if (!post) {
    notFound();
  }

  const cover =
    post.coverImage && typeof post.coverImage === 'object'
      ? (post.coverImage as PopulatedMedia)
      : null;
  const category =
    post.category && typeof post.category === 'object'
      ? (post.category as PopulatedCategory)
      : null;

  const displayDate =
    typeof post.publishedAt === 'string' && post.publishedAt
      ? post.publishedAt
      : post.updatedAt;

  const storedMinutes =
    typeof post.readingTimeMinutes === 'number' && post.readingTimeMinutes > 0
      ? post.readingTimeMinutes
      : 0;
  const readingMinutes =
    storedMinutes > 0
      ? storedMinutes
      : estimateReadingTimeMinutes(post.content, 200);

  const navbarMenu = frontendMenus[0];
  const canEdit =
    reqCtx.user?.role === 'admin' || reqCtx.user?.role === 'editor';
  const siteName =
    typeof settings.siteName === 'string' && settings.siteName.trim()
      ? settings.siteName.trim()
      : 'rvcms Studio';
  const articleJsonLd = buildArticleJsonLd({
    title: String(post.title ?? 'Untitled'),
    description:
      typeof post.excerpt === 'string' && post.excerpt.trim()
        ? post.excerpt.trim()
        : undefined,
    url: absolutizeUrl(`/posts/${encodeURIComponent(decodedSlug)}`),
    imageUrl: cover?.url ?? null,
    publishedAt:
      typeof post.publishedAt === 'string' ? post.publishedAt : null,
    updatedAt: typeof post.updatedAt === 'string' ? post.updatedAt : null,
    siteName,
  });

  const logoUrl = await resolveMediaUrl(cms, settings.siteLogo);

  return (
    <SiteShell
      settings={settings}
      siteTheme={siteTheme}
      logoUrl={logoUrl}
      menuItems={navbarMenu?.items ?? []}
      activeLocale={activeLocale}
      currentPath={`/posts/${encodeURIComponent(decodedSlug)}`}
      isDraftPreview={isDraftPreview}
      draftStatus={String(post.status ?? 'draft')}
      draftLabel="post"
      editHref={
        canEdit
          ? `/admin/collections/posts/${encodeURIComponent(post.id)}`
          : null
      }
      editLabel={activeLocale === 'id' ? 'Edit Artikel' : 'Edit Post'}
      containerClassName="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-8"
    >
      <JsonLd data={articleJsonLd} />
      <div className="mb-8">
        <Link
          href={activeLocale === 'id' ? '/posts?lang=id' : '/posts'}
          className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.16em] text-[var(--pub-subtle)] transition hover:text-[var(--site-accent,#0f766e)]"
        >
          <span aria-hidden="true">←</span>
          <span>
            {activeLocale === 'id' ? 'Semua artikel' : 'All articles'}
          </span>
        </Link>
      </div>

      <article className="rounded-3xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-7 shadow-[0_18px_40px_-28px_rgba(24,21,18,0.22)] sm:p-11 lg:px-16 lg:py-14">
        <header className="mb-8">
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs uppercase tracking-wider text-[var(--pub-subtle)]">
            {category?.name && (
              <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-2.5 py-0.5 font-semibold text-[var(--site-accent,#0f766e)]">
                {category.name}
              </span>
            )}
            {displayDate && (
              <time dateTime={displayDate}>
                {new Date(displayDate).toLocaleDateString(
                  activeLocale === 'id' ? 'id-ID' : 'en-US',
                  {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  },
                )}
              </time>
            )}
            {readingMinutes > 0 && (
              <span className="inline-flex items-center gap-1.5">
                {displayDate && <span aria-hidden="true">·</span>}
                <span>
                  {activeLocale === 'id'
                    ? `${readingMinutes} menit baca`
                    : `${readingMinutes} min read`}
                </span>
              </span>
            )}
          </div>

          <h1 className="rvcms-display mt-4 text-4xl font-normal leading-[1.1] tracking-tight text-[var(--pub-ink)] sm:text-5xl">
            {String(post.title ?? 'Untitled')}
          </h1>

          {typeof post.excerpt === 'string' && post.excerpt.trim() && (
            <p className="mt-4 text-lg leading-relaxed text-[var(--pub-muted)]">
              {post.excerpt}
            </p>
          )}
        </header>

        {cover?.url && (
          <figure className="mb-8 overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface-alt)]">
            <img
              src={cover.url}
              alt={String(cover.alt ?? post.title ?? '')}
              className="max-h-[540px] w-full object-cover"
            />
            {typeof cover.caption === 'string' && cover.caption.trim() && (
              <figcaption className="px-4 py-2.5 text-center text-xs text-[var(--pub-subtle)]">
                {cover.caption}
              </figcaption>
            )}
          </figure>
        )}

        <div className="border-t border-[var(--pub-border-subtle)] pt-7">
          <TipTapRenderer doc={post.content} />
        </div>
      </article>
    </SiteShell>
  );
}
