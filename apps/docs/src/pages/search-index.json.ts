import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { getDocMeta, normalizeDocSlug, withBase } from '../lib/docs-meta';

interface SearchEntry {
  kind: 'page' | 'section';
  title: string;
  group: string;
  description: string;
  href: string;
  body: string;
}

function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

export const GET: APIRoute = async () => {
  const [docs, changelog] = await Promise.all([
    getCollection('docs'),
    getCollection('changelog'),
  ]);

  const items: SearchEntry[] = [];

  for (const entry of docs) {
    const slug = normalizeDocSlug(entry.id);
    const meta = getDocMeta(slug);
    const title = meta?.title ?? slug;
    const group = meta?.group ?? 'Documentation';
    const description = meta?.description ?? '';
    const raw = entry.body ?? '';
    const href = withBase(`/docs/${slug}`);

    items.push({
      kind: 'page',
      title,
      group,
      description,
      href,
      body: stripMarkdown(raw).slice(0, 4000),
    });

    const headingMatches = raw.matchAll(/^##\s+(.+)$/gm);
    for (const m of headingMatches) {
      const headingText = m[1]?.trim().replace(/`/g, '') ?? '';
      if (!headingText) continue;
      items.push({
        kind: 'section',
        title: headingText,
        group: title,
        description: `Section in ${title}`,
        href: `${href}#${slugifyHeading(headingText)}`,
        body: `${title} ${headingText}`,
      });
    }
  }

  const cl = changelog[0];
  if (cl) {
    items.push({
      kind: 'page',
      title: 'Changelog',
      group: 'Project',
      description: 'Release notes and version history for rvcms.',
      href: withBase('/changelog'),
      body: stripMarkdown(cl.body ?? '').slice(0, 2500),
    });
  }

  return new Response(JSON.stringify(items), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
