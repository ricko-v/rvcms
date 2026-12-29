import { createRVCMSRssHandler } from '@rvcms/next';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export const GET = createRVCMSRssHandler(getCMS, {
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
});
