import { ImageResponse } from 'next/og';
import { getStore } from '@/lib/store';

export const runtime = 'nodejs';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const data = await getStore().getPublicShare(token, false);

  const isProtected =
    data.status === 'requires_password' || data.status === 'requires_reveal';
  const title = isProtected
    ? 'Protected Share'
    : data.item?.title || data.item?.fileName || 'Shared via Tray';
  const badge = isProtected
    ? 'LOCKED'
    : (data.item?.kind || 'TRAY').toUpperCase();

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          backgroundColor: '#F7F5F0',
          color: '#1C1917',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#1C1917',
              color: '#F7F5F0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '24px',
              fontWeight: 700,
            }}
          >
            T
          </div>
          <span style={{ fontSize: '32px', fontWeight: 700 }}>Tray</span>
          <span
            style={{
              marginLeft: 'auto',
              padding: '8px 18px',
              borderRadius: '999px',
              backgroundColor: '#D9532F',
              color: '#FFFFFF',
              fontSize: '18px',
              fontWeight: 600,
            }}
          >
            {badge}
          </span>
        </div>

        <div
          style={{
            fontSize: '54px',
            fontWeight: 700,
            lineHeight: 1.15,
            maxWidth: '960px',
          }}
        >
          {title.slice(0, 80)}
        </div>

        <div style={{ fontSize: '22px', color: '#78716C' }}>
          Personal Scratchpad &amp; Quick File Drop
        </div>
      </div>
    ),
    { ...size }
  );
}
