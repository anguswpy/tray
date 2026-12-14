import { deriveSiteName } from './detect';
import type { UrlMeta } from './types';

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0'
  ) {
    return true;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    ) {
      return true;
    }
  }
  return false;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const patterns = [
      new RegExp(
        `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`,
        'i'
      ),
      new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`,
        'i'
      ),
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m?.[1]) return decodeHtmlEntities(m[1]);
    }
  }
  return undefined;
}

export async function enrichUrlMeta(url: string, baseMeta: UrlMeta): Promise<UrlMeta> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return baseMeta;
    }
    if (isPrivateOrBlockedHost(parsed.hostname)) {
      return baseMeta;
    }

    const res = await fetch(url, {
      signal: AbortSignal.timeout(2500),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('text/html')) {
      return baseMeta;
    }

    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      let bytes = 0;
      while (bytes < 131072) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (html.includes('</head>')) break;
      }
      reader.cancel().catch(() => {});
    } else {
      html = (await res.text()).slice(0, 131072);
    }

    const ogTitle = extractMetaContent(html, ['og:title', 'twitter:title']);
    const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = (ogTitle || (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : undefined))
      ?.replace(/\s+/g, ' ')
      .slice(0, 140);

    const description = extractMetaContent(html, [
      'og:description',
      'twitter:description',
      'description',
    ])
      ?.replace(/\s+/g, ' ')
      .slice(0, 240);

    let image = extractMetaContent(html, ['og:image', 'twitter:image']);
    if (image) {
      try {
        const resolved = new URL(image, url);
        image =
          resolved.protocol === 'http:' || resolved.protocol === 'https:'
            ? resolved.toString()
            : undefined;
      } catch {
        image = undefined;
      }
    }

    const siteName =
      extractMetaContent(html, ['og:site_name', 'application-name'])?.slice(0, 60) ||
      baseMeta.siteName ||
      deriveSiteName(parsed.hostname);

    return {
      ...baseMeta,
      siteName,
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(image ? { image } : {}),
    };
  } catch {
    return baseMeta;
  }
}
