import { sanitizeRelativeRedirect } from '@rvcms/core';
import { extractCredentials } from '@rvcms/next/api';
import { draftMode } from 'next/headers';
import { NextResponse } from 'next/server';
import { getCMS } from '@/cms/rvcms.config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const redirectPath = sanitizeRelativeRedirect(url.searchParams.get('redirect'));

  const cms = await getCMS();
  const credentials = extractCredentials(request, cms.config.auth.cookieName);
  const reqCtx = await cms.auth.resolveRequestContext(credentials);

  if (!reqCtx.user) {
    return NextResponse.redirect(new URL('/admin', url.origin));
  }

  const dm = await draftMode();
  dm.enable();

  return NextResponse.redirect(new URL(redirectPath, url.origin));
}
