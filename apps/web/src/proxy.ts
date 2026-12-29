import { createRVCMSRedirectProxy } from '@rvcms/next';
import { NextResponse, type NextRequest } from 'next/server';

const redirectProxy = createRVCMSRedirectProxy();

export async function proxy(request: NextRequest) {
  const redirected = await redirectProxy(request);
  if (redirected) return redirected;
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|admin|_next/static|_next/image|favicon.ico).*)'],
};
