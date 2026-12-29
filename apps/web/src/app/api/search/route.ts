import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export interface PublicSearchItem {
  kind: 'page' | 'post';
  id: string;
  title: string;
  excerpt?: string;
  href: string;
  badge?: string;
}

function withLang(path: string, locale: 'en' | 'id'): string {
  if (locale !== 'id') return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}lang=id`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get('q') ?? '').trim().slice(0, 100);
  const activeLocale: 'en' | 'id' =
    searchParams.get('lang') === 'id' ? 'id' : 'en';
  const qLower = query.toLowerCase();

  const cms = await getCMS();
  const pagesCol = cms.config.collectionMap.get('pages');
  if (!pagesCol || !pagesCol.fields.some((f) => f.localized)) {
    await cms.refreshDynamicContentTypes().catch(() => {});
  }
  const hasPages = cms.config.collectionMap.has('pages');

  const [settings, postsRes, pagesRes] = await Promise.all([
    cms.getGlobal('site_settings', {
      req: { user: null, overrideAccess: true },
      locale: activeLocale,
    }),
    cms
      .find(
        'posts',
        {
          status: 'published',
          sort: '-createdAt',
          limit: 50,
          populate: ['category'],
          locale: activeLocale,
        },
        { req: { user: null } },
      )
      .catch(() => null),
    hasPages
      ? cms
          .find(
            'pages',
            {
              status: 'published',
              sort: '-updatedAt',
              limit: 50,
              locale: activeLocale,
            },
            { req: { user: null } },
          )
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const homePageSlug =
    typeof settings.homePageSlug === 'string' && settings.homePageSlug.trim()
      ? settings.homePageSlug.trim().toLowerCase()
      : 'home';

  const pages = (pagesRes?.docs ?? []).map((doc) => {
    const slug = String(doc.slug ?? doc.id).trim();
    const isHome = slug.toLowerCase() === homePageSlug;
    const title = String(doc.title ?? slug);
    const excerpt =
      typeof doc.excerpt === 'string' && doc.excerpt.trim()
        ? doc.excerpt.trim()
        : undefined;
    return {
      item: {
        kind: 'page' as const,
        id: doc.id,
        title,
        excerpt,
        href: withLang(isHome ? '/' : `/${encodeURIComponent(slug)}`, activeLocale),
        badge: isHome
          ? activeLocale === 'id'
            ? 'Beranda'
            : 'Home'
          : `/${slug}`,
      },
      haystack: `${title} ${excerpt ?? ''} ${slug}`.toLowerCase(),
      titleMatch: title.toLowerCase().includes(qLower),
    };
  });

  const posts = (postsRes?.docs ?? []).map((doc) => {
    const slug = String(doc.slug ?? doc.id).trim();
    const title = String(doc.title ?? slug);
    const excerpt =
      typeof doc.excerpt === 'string' && doc.excerpt.trim()
        ? doc.excerpt.trim()
        : undefined;
    const category =
      doc.category && typeof doc.category === 'object'
        ? (doc.category as { name?: string })
        : null;
    const categoryName =
      typeof category?.name === 'string' ? category.name.trim() : undefined;
    return {
      item: {
        kind: 'post' as const,
        id: doc.id,
        title,
        excerpt,
        href: withLang(`/posts/${encodeURIComponent(slug)}`, activeLocale),
        badge: categoryName,
      },
      haystack: `${title} ${excerpt ?? ''} ${slug} ${categoryName ?? ''}`.toLowerCase(),
      titleMatch: title.toLowerCase().includes(qLower),
    };
  });

  let matchedPages: PublicSearchItem[];
  let matchedPosts: PublicSearchItem[];

  if (!qLower) {
    matchedPages = pages.slice(0, 4).map((p) => p.item);
    matchedPosts = posts.slice(0, 4).map((p) => p.item);
  } else {
    matchedPages = pages
      .filter((p) => p.haystack.includes(qLower))
      .sort((a, b) => Number(b.titleMatch) - Number(a.titleMatch))
      .slice(0, 8)
      .map((p) => p.item);
    matchedPosts = posts
      .filter((p) => p.haystack.includes(qLower))
      .sort((a, b) => Number(b.titleMatch) - Number(a.titleMatch))
      .slice(0, 8)
      .map((p) => p.item);
  }

  return new Response(
    JSON.stringify({
      query,
      locale: activeLocale,
      items: [...matchedPages, ...matchedPosts],
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    },
  );
}
