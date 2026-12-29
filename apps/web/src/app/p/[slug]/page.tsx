import { permanentRedirect } from 'next/navigation';

export default async function LegacyPageRedirect({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  permanentRedirect(`/${encodeURIComponent(decodeURIComponent(slug))}`);
}
