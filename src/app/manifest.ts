import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tray — Personal Scratchpad & File Drop',
    short_name: 'Tray',
    description:
      'Fast cross-ecosystem personal scratchpad, clipboard inbox, and quick-share file drop.',
    start_url: '/',
    display: 'standalone',
    background_color: '#fafafa',
    theme_color: '#09090b',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    share_target: {
      action: '/api/share-target',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [
          {
            name: 'files',
            accept: ['image/*', 'application/pdf', 'audio/*', 'video/*', '*/*'],
          },
        ],
      },
    },
  };
}
