import { sanitizeRelativeRedirect } from '@rvcms/core';
import { draftMode } from 'next/headers';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const redirectPath = sanitizeRelativeRedirect(url.searchParams.get('redirect'));

  const dm = await draftMode();
  dm.disable();

  return NextResponse.redirect(new URL(redirectPath, url.origin));
}
