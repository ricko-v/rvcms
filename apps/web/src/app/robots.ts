import { generateRVCMSRobots } from '@rvcms/next';
import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  return generateRVCMSRobots({ siteUrl });
}
