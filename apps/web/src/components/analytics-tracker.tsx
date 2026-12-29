'use client';

import { useEffect } from 'react';

export function AnalyticsTracker({
  path,
  locale,
  disabled = false,
}: {
  path: string;
  locale: 'en' | 'id';
  disabled?: boolean;
}) {
  useEffect(() => {
    if (disabled || typeof window === 'undefined') return;
    if (
      path.startsWith('/admin') ||
      path.startsWith('/api') ||
      path.startsWith('/_next')
    ) {
      return;
    }

    const payload = JSON.stringify({
      path,
      locale,
      referrer: document.referrer || null,
    });

    try {
      if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: 'application/json' });
        const sent = navigator.sendBeacon('/api/cms/analytics/track', blob);
        if (sent) return;
      }
      void fetch('/api/cms/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Never interrupt page rendering for analytics errors
    }
  }, [path, locale, disabled]);

  return null;
}
