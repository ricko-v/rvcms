import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

function safeHex(val: string | null, fallback: string): string {
  if (!val) return fallback;
  const trimmed = val.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

function clampText(val: string | null, max: number, fallback = ''): string {
  if (!val) return fallback;
  const trimmed = val.trim().replace(/\s+/g, ' ');
  if (!trimmed) return fallback;
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = clampText(
    searchParams.get('title'),
    110,
    'rvcms — Universal Headless CMS',
  );
  const subtitle = clampText(searchParams.get('subtitle'), 180, '');
  const site = clampText(searchParams.get('site'), 48, 'rvcms Studio');
  const badge = clampText(searchParams.get('badge'), 40, '');
  const accent = safeHex(searchParams.get('accent'), '#0f766e');
  const bg = safeHex(searchParams.get('bg'), '#f6f1e9');

  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: bg,
          padding: '64px 72px',
          fontFamily: 'sans-serif',
          color: '#181512',
          position: 'relative',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '12px',
            backgroundColor: accent,
          }}
        />

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '16px',
                height: '16px',
                borderRadius: '9999px',
                backgroundColor: accent,
              }}
            />
            <span
              style={{
                fontSize: '28px',
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: '#181512',
              }}
            >
              {site}
            </span>
          </div>

          {badge ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 18px',
                borderRadius: '9999px',
                border: `2px solid ${accent}`,
                color: accent,
                fontSize: '18px',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.12em',
              }}
            >
              {badge}
            </div>
          ) : (
            <div />
          )}
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '24px',
            maxWidth: '1000px',
          }}
        >
          <div
            style={{
              fontSize: title.length > 64 ? '52px' : '64px',
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
              color: '#181512',
            }}
          >
            {title}
          </div>
          {subtitle ? (
            <div
              style={{
                fontSize: '26px',
                lineHeight: 1.4,
                color: '#57534e',
                maxWidth: '920px',
              }}
            >
              {subtitle}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid #dfd7c9',
            paddingTop: '24px',
            fontSize: '20px',
            color: '#78716c',
          }}
        >
          <span>Universal Headless CMS · Next.js</span>
          <span style={{ color: accent, fontWeight: 700 }}>{site}</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    },
  );
}
