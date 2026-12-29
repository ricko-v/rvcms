import { generateRVCMSSitemap } from '@rvcms/next';
import type { MetadataRoute } from 'next';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const cms = await getCMS();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  return generateRVCMSSitemap(cms, { siteUrl });
}
