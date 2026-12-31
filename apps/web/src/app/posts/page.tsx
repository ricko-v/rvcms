import { estimateReadingTimeMinutes } from '@rvcms/core';
import { resolveSiteThemeForRequest } from '@rvcms/next/themes';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { getCMS } from '@/cms/rvcms.config';
import { SiteShell } from '@/components/site-shell';
import { buildPageMetadata, resolveMediaUrl, safeHex } from '@/lib/seo';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 9;

interface PopulatedMedia {
  url?: string;
  alt?: string;
}

interface PopulatedCategory {
  id?: string;
  slug?: string;
  name?: string;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const { lang } = await searchParams;
  const activeLocale: 'en' | 'id' = lang === 'id' ? 'id' : 'en';
  const cms = await getCMS();
  const settings = await cms.getGlobal('site_settings', {
    req: { user: null, overrideAccess: true },
    locale: activeLocale,
  });
  const siteName =
    typeof settings.siteName === 'string' && settings.siteName.trim()
      ? settings.siteName.trim()
      : 'rvcms Studio';
  const title =
    activeLocale === 'id' ? `Artikel — ${siteName}` : `Articles — ${siteName}`;
  const description =
    activeLocale === 'id'
      ? 'Kumpulan panduan, arsitektur, dan catatan rilis terbaru.'
      : 'Latest guides, engineering notes, and release updates.';
  const [faviconUrl, resolvedTheme] = await Promise.all([
    resolveMediaUrl(cms, settings.favicon),
    cms.getResolvedSiteTheme(),
  ]);

  return buildPageMetadata({
    title,
    description,
    path: '/posts',
    siteName,
    accent: safeHex(resolvedTheme.tokens.accent, '#0f766e'),
    bg: safeHex(resolvedTheme.tokens.canvas, '#f6f1e9'),
    badge: activeLocale === 'id' ? 'Artikel' : 'Journal',
    faviconUrl,
    type: 'website',
  });
}

function buildArchiveUrl(params: {
  lang: 'en' | 'id';
  category?: string;
  q?: string;
  page?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.lang === 'id') qs.set('lang', 'id');
  if (params.category) qs.set('category', params.category);
  if (params.q) qs.set('q', params.q);
  if (params.page && params.page > 1) qs.set('page', String(params.page));
  const str = qs.toString();
  return str ? `/posts?${str}` : '/posts';
}

export default async function PostsIndexPage({
  searchParams,
}: {
  searchParams: Promise<{
    lang?: string;
    category?: string;
    q?: string;
    page?: string;
    rvcms_theme?: string;
  }>;
}) {
  const sp = await searchParams;
  const { lang, category: categoryParam, q: qParam, page: pageParam } = sp;
  const activeLocale: 'en' | 'id' = lang === 'id' ? 'id' : 'en';
  const isId = activeLocale === 'id';
  const selectedCategory = (categoryParam ?? '').trim().toLowerCase();
  const searchQuery = (qParam ?? '').trim();
  const searchLower = searchQuery.toLowerCase();
  const requestedPage = Math.max(1, Number.parseInt(pageParam ?? '1', 10) || 1);

  const cms = await getCMS();
  const cookieStore = await cookies();
  const sessionToken =
    cookieStore.get(cms.config.auth.cookieName)?.value ?? null;
  const reqCtx = await cms.auth.resolveRequestContext({ sessionToken });

  const [settings, frontendMenus, categoriesRes, postsRes, siteTheme] = await Promise.all([
    cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
      locale: activeLocale,
    }),
    cms.getAccessibleMenus({ location: 'frontend', req: reqCtx }),
    cms
      .find(
        'categories',
        { sort: 'name', limit: 100, locale: activeLocale },
        { req: { user: null } },
      )
      .catch(() => null),
    cms
      .find(
        'posts',
        {
          status: 'published',
          sort: '-createdAt',
          limit: 200,
          populate: ['coverImage', 'category'],
          locale: activeLocale,
        },
        { req: { user: null } },
      )
      .catch(() => null),
    resolveSiteThemeForRequest(cms, {
      searchParams: sp,
      cookieHeader: cookieStore.toString(),
    }),
  ]);

  const logoUrl = await resolveMediaUrl(cms, settings.siteLogo);
  const navbarMenu = frontendMenus[0];
  const allPosts = postsRes?.docs ?? [];
  const categories = categoriesRes?.docs ?? [];

  const categoryCounts = new Map<string, number>();
  for (const post of allPosts) {
    const cat =
      post.category && typeof post.category === 'object'
        ? (post.category as PopulatedCategory)
        : null;
    if (cat?.slug) {
      const slugKey = cat.slug.toLowerCase();
      categoryCounts.set(slugKey, (categoryCounts.get(slugKey) ?? 0) + 1);
    }
  }

  const filteredPosts = allPosts.filter((post) => {
    const cat =
      post.category && typeof post.category === 'object'
        ? (post.category as PopulatedCategory)
        : null;
    if (selectedCategory && cat?.slug?.toLowerCase() !== selectedCategory) {
      return false;
    }
    if (searchLower) {
      const hay = `${String(post.title ?? '')} ${String(post.excerpt ?? '')} ${String(post.slug ?? '')} ${cat?.name ?? ''}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pagePosts = filteredPosts.slice(startIdx, startIdx + PAGE_SIZE);

  const showSpotlight =
    currentPage === 1 && !selectedCategory && !searchLower && pagePosts.length > 0;
  const spotlightPost = showSpotlight
    ? (pagePosts.find((p) => Boolean(p.featured)) ?? pagePosts[0])
    : null;
  const gridPosts = spotlightPost
    ? pagePosts.filter((p) => p.id !== spotlightPost.id)
    : pagePosts;

  const canEdit =
    reqCtx.user?.role === 'admin' || reqCtx.user?.role === 'editor';

  const formatPostDate = (post: Record<string, unknown>) => {
    const raw =
      typeof post.publishedAt === 'string' && post.publishedAt
        ? post.publishedAt
        : post.updatedAt;
    if (typeof raw !== 'string' || !raw) return null;
    return new Date(raw).toLocaleDateString(isId ? 'id-ID' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatReadingTime = (post: Record<string, unknown>): string | null => {
    const stored =
      typeof post.readingTimeMinutes === 'number' && post.readingTimeMinutes > 0
        ? post.readingTimeMinutes
        : 0;
    const mins =
      stored > 0 ? stored : estimateReadingTimeMinutes(post.content, 200);
    if (mins <= 0) return null;
    return isId ? `${mins} menit baca` : `${mins} min read`;
  };

  return (
    <SiteShell
      settings={settings}
      siteTheme={siteTheme}
      logoUrl={logoUrl}
      menuItems={navbarMenu?.items ?? []}
      activeLocale={activeLocale}
      currentPath={buildArchiveUrl({
        lang: activeLocale,
        category: selectedCategory || undefined,
        q: searchQuery || undefined,
        page: currentPage > 1 ? currentPage : undefined,
      }).replace(/[?&]lang=(en|id)/, '')}
      editHref={canEdit ? '/admin/collections/posts' : null}
      editLabel={isId ? 'Kelola Artikel' : 'Manage Posts'}
    >
      <div className="space-y-12">
        {/* Header & Inline Search */}
        <section className="rvcms-hero-grid rounded-[28px] border border-[var(--pub-border)] px-6 py-12 sm:px-10 sm:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-[var(--site-accent,#0f766e)]">
              <span aria-hidden="true" className="h-px w-5 bg-[var(--site-accent,#0f766e)]/50" />
              <span>{isId ? 'Jurnal & Panduan' : 'Journal & Guides'}</span>
              <span aria-hidden="true" className="h-px w-5 bg-[var(--site-accent,#0f766e)]/50" />
            </div>
            <h1 className="rvcms-display mt-3 text-4xl font-normal tracking-tight text-[var(--pub-ink)] sm:text-5xl">
              {isId ? 'Semua Artikel' : 'All Articles'}
            </h1>
            <p className="mt-3 text-base leading-relaxed text-[var(--pub-muted)]">
              {isId
                ? 'Catatan arsitektur, panduan penggunaan Studio, dan kabar rilis terbaru.'
                : 'Architecture notes, Studio guides, and the latest release updates.'}
            </p>

            <form
              method="GET"
              action="/posts"
              className="mx-auto mt-7 flex max-w-lg items-center gap-2"
            >
              {activeLocale === 'id' && (
                <input type="hidden" name="lang" value="id" />
              )}
              {selectedCategory && (
                <input type="hidden" name="category" value={selectedCategory} />
              )}
              <input
                type="search"
                name="q"
                defaultValue={searchQuery}
                placeholder={
                  isId ? 'Cari judul atau topik...' : 'Search title or topic...'
                }
                className="rvcms-form-control w-full rounded-full border border-[var(--pub-border)] bg-[var(--pub-input-bg)] px-4 py-2.5 text-sm text-[var(--pub-ink)] placeholder:text-[var(--pub-subtle)]"
              />
              <button
                type="submit"
                className="shrink-0 rounded-full bg-[var(--site-accent,#0f766e)] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
              >
                {isId ? 'Cari' : 'Search'}
              </button>
            </form>
          </div>
        </section>

        {/* Category Filter Pills */}
        {categories.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link
              href={buildArchiveUrl({
                lang: activeLocale,
                q: searchQuery || undefined,
              })}
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                !selectedCategory
                  ? 'border-[var(--site-accent,#0f766e)] bg-[var(--site-accent,#0f766e)] text-white'
                  : 'border-[var(--pub-border)] bg-[var(--pub-surface)] text-[var(--pub-muted)] hover:border-[var(--site-accent,#0f766e)] hover:text-[var(--pub-ink)]'
              }`}
            >
              {isId ? 'Semua' : 'All'} ({allPosts.length})
            </Link>
            {categories.map((cat) => {
              const slug = String(cat.slug ?? '').trim().toLowerCase();
              const isSelected = selectedCategory === slug;
              const count = categoryCounts.get(slug) ?? 0;
              return (
                <Link
                  key={cat.id}
                  href={buildArchiveUrl({
                    lang: activeLocale,
                    category: slug,
                    q: searchQuery || undefined,
                  })}
                  className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? 'border-[var(--site-accent,#0f766e)] bg-[var(--site-accent,#0f766e)] text-white'
                      : 'border-[var(--pub-border)] bg-[var(--pub-surface)] text-[var(--pub-muted)] hover:border-[var(--site-accent,#0f766e)] hover:text-[var(--pub-ink)]'
                  }`}
                >
                  {String(cat.name ?? slug)} ({count})
                </Link>
              );
            })}
          </div>
        )}

        {/* Results */}
        {filteredPosts.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[var(--pub-border)] bg-[var(--pub-surface)] p-12 text-center">
            <p className="text-sm text-[var(--pub-muted)]">
              {isId
                ? 'Tidak ada artikel yang cocok dengan filter saat ini.'
                : 'No articles match the current filter.'}
            </p>
            {(selectedCategory || searchQuery) && (
              <Link
                href={buildArchiveUrl({ lang: activeLocale })}
                className="mt-4 inline-flex rounded-full border border-[var(--pub-border)] px-4 py-2 text-xs font-semibold text-[var(--site-accent,#0f766e)] hover:border-[var(--site-accent,#0f766e)]"
              >
                {isId ? 'Reset filter' : 'Reset filters'}
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Spotlight Featured Article */}
            {spotlightPost && (() => {
              const slug = encodeURIComponent(
                String(spotlightPost.slug ?? spotlightPost.id),
              );
              const cover =
                spotlightPost.coverImage &&
                typeof spotlightPost.coverImage === 'object'
                  ? (spotlightPost.coverImage as PopulatedMedia)
                  : null;
              const category =
                spotlightPost.category &&
                typeof spotlightPost.category === 'object'
                  ? (spotlightPost.category as PopulatedCategory)
                  : null;
              const dateLabel = formatPostDate(spotlightPost);
              const readingTimeLabel = formatReadingTime(spotlightPost);
              return (
                <Link
                  href={`/posts/${slug}${activeLocale === 'id' ? '?lang=id' : ''}`}
                  className="group grid overflow-hidden rounded-[28px] border border-[var(--pub-border)] bg-[var(--pub-surface)] shadow-[0_18px_40px_-28px_rgba(24,21,18,0.22)] transition hover:border-[var(--site-accent,#0f766e)]/60 lg:grid-cols-12"
                >
                  <div className="lg:col-span-7">
                    {cover?.url ? (
                      <div className="h-64 w-full overflow-hidden bg-[var(--pub-surface-alt)] lg:h-full">
                        <img
                          src={cover.url}
                          alt={String(cover.alt ?? spotlightPost.title ?? '')}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                    ) : (
                      <div className="rvcms-hero-grid flex h-full min-h-[220px] flex-col justify-between p-8">
                        <span className="inline-flex w-fit rounded-full bg-[var(--site-accent,#0f766e)] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-white">
                          {isId ? 'Pilihan Redaksi' : 'Featured'}
                        </span>
                        <div className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--pub-subtle)]">
                          /{String(spotlightPost.slug ?? '')}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col justify-center p-7 sm:p-10 lg:col-span-5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--pub-subtle)]">
                      {category?.name && (
                        <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-2.5 py-0.5 font-semibold text-[var(--site-accent,#0f766e)]">
                          {category.name}
                        </span>
                      )}
                      {dateLabel && <span>{dateLabel}</span>}
                      {readingTimeLabel && (
                        <span className="inline-flex items-center gap-2">
                          {dateLabel && <span aria-hidden="true">·</span>}
                          <span>{readingTimeLabel}</span>
                        </span>
                      )}
                    </div>
                    <h2 className="rvcms-display mt-4 text-3xl font-normal leading-tight text-[var(--pub-ink)] transition group-hover:text-[var(--site-accent,#0f766e)]">
                      {String(spotlightPost.title ?? 'Untitled')}
                    </h2>
                    {typeof spotlightPost.excerpt === 'string' && (
                      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[var(--pub-muted)]">
                        {spotlightPost.excerpt}
                      </p>
                    )}
                    <div className="mt-6 text-xs font-semibold text-[var(--site-accent,#0f766e)]">
                      {isId ? 'Baca artikel lengkap →' : 'Read full article →'}
                    </div>
                  </div>
                </Link>
              );
            })()}

            {/* Article Grid */}
            {gridPosts.length > 0 && (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {gridPosts.map((post) => {
                  const slug = encodeURIComponent(String(post.slug ?? post.id));
                  const cover =
                    post.coverImage && typeof post.coverImage === 'object'
                      ? (post.coverImage as PopulatedMedia)
                      : null;
                  const category =
                    post.category && typeof post.category === 'object'
                      ? (post.category as PopulatedCategory)
                      : null;
                  const dateLabel = formatPostDate(post);
                  const readingTimeLabel = formatReadingTime(post);
                  return (
                    <Link
                      key={post.id}
                      href={`/posts/${slug}${activeLocale === 'id' ? '?lang=id' : ''}`}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] shadow-[0_12px_30px_-24px_rgba(24,21,18,0.22)] transition duration-200 hover:-translate-y-0.5 hover:border-[var(--site-accent,#0f766e)]/60"
                    >
                      {cover?.url && (
                        <div className="h-44 w-full overflow-hidden bg-[var(--pub-surface-alt)]">
                          <img
                            src={cover.url}
                            alt={String(cover.alt ?? post.title ?? '')}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                          />
                        </div>
                      )}
                      <div className="flex flex-1 flex-col p-6">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--pub-subtle)]">
                          {category?.name && (
                            <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-2 py-0.5 font-semibold text-[var(--site-accent,#0f766e)]">
                              {category.name}
                            </span>
                          )}
                          {dateLabel && <span>{dateLabel}</span>}
                          {readingTimeLabel && (
                            <span className="inline-flex items-center gap-2">
                              {dateLabel && <span aria-hidden="true">·</span>}
                              <span>{readingTimeLabel}</span>
                            </span>
                          )}
                        </div>
                        <h3 className="rvcms-display mt-3 text-xl font-normal leading-snug text-[var(--pub-ink)] transition group-hover:text-[var(--site-accent,#0f766e)]">
                          {String(post.title ?? 'Untitled')}
                        </h3>
                        {typeof post.excerpt === 'string' && (
                          <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-[var(--pub-muted)]">
                            {post.excerpt}
                          </p>
                        )}
                        <div className="mt-auto pt-5 text-xs font-semibold text-[var(--site-accent,#0f766e)]">
                          {isId ? 'Baca artikel →' : 'Read article →'}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-4">
                {currentPage > 1 && (
                  <Link
                    href={buildArchiveUrl({
                      lang: activeLocale,
                      category: selectedCategory || undefined,
                      q: searchQuery || undefined,
                      page: currentPage - 1,
                    })}
                    className="rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] px-4 py-2 text-xs font-semibold text-[var(--pub-ink)] transition hover:border-[var(--site-accent,#0f766e)]"
                  >
                    ← {isId ? 'Sebelumnya' : 'Previous'}
                  </Link>
                )}
                <span className="font-mono text-xs text-[var(--pub-subtle)]">
                  {currentPage} / {totalPages}
                </span>
                {currentPage < totalPages && (
                  <Link
                    href={buildArchiveUrl({
                      lang: activeLocale,
                      category: selectedCategory || undefined,
                      q: searchQuery || undefined,
                      page: currentPage + 1,
                    })}
                    className="rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] px-4 py-2 text-xs font-semibold text-[var(--pub-ink)] transition hover:border-[var(--site-accent,#0f766e)]"
                  >
                    {isId ? 'Berikutnya' : 'Next'} →
                  </Link>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </SiteShell>
  );
}
