import type { ItemKind, ShareExpiryOption, UrlMeta } from './types';

export interface DetectedTextResult {
  kind: 'link' | 'code' | 'markdown' | 'text';
  title: string | null;
  language: string | null;
  url: string | null;
  urlMeta: UrlMeta | null;
  extractedTags: string[];
}

export function detectTextKind(raw: string): DetectedTextResult {
  const trimmed = raw.trim();

  // 1. Single-line URL (full http(s):// or bare domain like github.com/user/repo)
  const CODE_OR_FILE_EXT = new Set([
    'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'rb', 'go', 'rs',
    'json', 'yaml', 'yml', 'toml', 'css', 'scss', 'html', 'md', 'txt',
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'pdf', 'zip', 'env', 'sql', 'sh',
  ]);
  const isFullUrl = /^https?:\/\/\S+$/i.test(trimmed);
  const bareMatch = !isFullUrl
    ? trimmed.match(
        /^(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:\/[^\s]*)?$/
      )
    : null;
  let isBareUrl = false;
  if (bareMatch) {
    const hostPart = trimmed.split('/')[0].split('?')[0].split('#')[0];
    const tld = hostPart.split('.').pop()?.toLowerCase() || '';
    if (
      /^[a-z]{2,24}$/.test(tld) &&
      !CODE_OR_FILE_EXT.has(tld) &&
      !trimmed.includes('..')
    ) {
      isBareUrl = true;
    }
  }

  if (isFullUrl || isBareUrl) {
    try {
      const normalized = isFullUrl ? trimmed : `https://${trimmed}`;
      const parsed = new URL(normalized);
      const cleanHostname = parsed.hostname.replace(/^www\./, '');
      const cleanPath =
        parsed.pathname && parsed.pathname !== '/'
          ? parsed.pathname.replace(/\/+$/, '')
          : '';
      return {
        kind: 'link',
        title: `${cleanHostname}${cleanPath}`,
        language: null,
        url: parsed.toString(),
        urlMeta: {
          hostname: cleanHostname,
          pathname: parsed.pathname || '/',
          protocol: parsed.protocol.replace(':', ''),
          siteName: deriveSiteName(cleanHostname),
          favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(cleanHostname)}&sz=64`,
        },
        extractedTags: [],
      };
    } catch {
      // fall through
    }
  }

  // 2. Fenced code block ```lang ... ```
  const fencedMatch = trimmed.match(/^```([a-zA-Z0-9_+-]*)\n[\s\S]*\n```$/);
  if (fencedMatch) {
    return {
      kind: 'code',
      title: null,
      language: normalizeLanguage(fencedMatch[1] || 'code'),
      url: null,
      urlMeta: null,
      extractedTags: [],
    };
  }

  // 3. Valid JSON object or array
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return {
        kind: 'code',
        title: 'JSON snippet',
        language: 'json',
        url: null,
        urlMeta: null,
        extractedTags: [],
      };
    } catch {
      // not valid JSON
    }
  }

  // 4. Strong code heuristics
  const codeLang = detectCodeLanguage(trimmed);
  if (codeLang) {
    return {
      kind: 'code',
      title: null,
      language: codeLang,
      url: null,
      urlMeta: null,
      extractedTags: [],
    };
  }

  // 5. Markdown heuristics (including GFM tables)
  const isMarkdown =
    /^\|.+\|\s*\n\|[\s:|-]+\|/m.test(trimmed) ||
    /^#{1,6}\s+.+/m.test(trimmed) ||
    /^[-*]\s+\[[ xX]\]\s+/m.test(trimmed) ||
    /\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(trimmed) ||
    /\*\*[^*]+\*\*/.test(trimmed) ||
    /```[\s\S]+```/.test(trimmed) ||
    (/^[-*]\s+.+/m.test(trimmed) && trimmed.includes('\n'));

  if (isMarkdown) {
    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/m);
    return {
      kind: 'markdown',
      title: headingMatch ? headingMatch[1].trim().slice(0, 80) : null,
      language: null,
      url: null,
      urlMeta: null,
      extractedTags: [],
    };
  }

  return {
    kind: 'text',
    title: null,
    language: null,
    url: null,
    urlMeta: null,
    extractedTags: [],
  };
}

function normalizeLanguage(lang: string): string {
  const lower = lang.toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    py: 'python',
    sh: 'bash',
    zsh: 'bash',
    shell: 'bash',
    yml: 'yaml',
  };
  return map[lower] || lower || 'code';
}

function detectCodeLanguage(text: string): string | null {
  const lines = text.split('\n');
  if (lines.length === 1 && text.length < 40) {
    if (/^(npm|pnpm|yarn|npx|git|docker|curl|brew|vercel|supabase)\s+/.test(text)) {
      return 'bash';
    }
    return null;
  }

  if (
    /\b(import|export)\s+.*\bfrom\s+['"]/.test(text) ||
    /\b(interface|type)\s+[A-Z]\w*\s*[={]/.test(text) ||
    /:\s*(string|number|boolean|Promise<)/.test(text)
  ) {
    return 'typescript';
  }
  if (
    /\b(const|let|var|function|async\s+function)\b/.test(text) &&
    (/[{}]/.test(text) || /=>/.test(text))
  ) {
    return 'javascript';
  }
  if (/^\s*(def|class|from\s+\w+\s+import|if\s+__name__\s*==)/m.test(text)) {
    return 'python';
  }
  if (/^\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b/im.test(text)) {
    return 'sql';
  }
  if (/^\s*(#!\/bin\/|export\s+\w+=|curl\s+-|docker\s+)/m.test(text)) {
    return 'bash';
  }
  if (/^\s*<(?:div|section|html|svg|button|form)\b/i.test(text)) {
    return 'html';
  }
  if (/^\s*(package\s+\w+|func\s+\w+\()/m.test(text)) {
    return 'go';
  }
  if (/^\s*(fn\s+\w+|let\s+mut\s+|impl\s+\w+)/m.test(text)) {
    return 'rust';
  }
  return null;
}

export function detectFileKind(mimeType: string, fileName: string): ItemKind {
  const mime = (mimeType || '').toLowerCase();
  const ext = fileName.split('.').pop()?.toLowerCase() || '';

  if (
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'heic', 'avif'].includes(ext)
  ) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  return 'file';
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? Math.round(val) : val.toFixed(1)} ${units[i]}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 10) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function computeExpiryIso(option: ShareExpiryOption): string | null {
  if (option === 'never') return null;
  const now = Date.now();
  const hours = option === '1h' ? 1 : option === '24h' ? 24 : 24 * 7;
  return new Date(now + hours * 60 * 60 * 1000).toISOString();
}

export function deriveSiteName(hostname: string): string {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  const known: Record<string, string> = {
    'github.com': 'GitHub',
    'youtube.com': 'YouTube',
    'youtu.be': 'YouTube',
    'x.com': 'X',
    'twitter.com': 'X',
    'nextjs.org': 'Next.js',
    'vercel.com': 'Vercel',
    'figma.com': 'Figma',
    'notion.so': 'Notion',
    'docs.google.com': 'Google Docs',
    'drive.google.com': 'Google Drive',
    'reddit.com': 'Reddit',
    'wikipedia.org': 'Wikipedia',
    'en.wikipedia.org': 'Wikipedia',
    'linkedin.com': 'LinkedIn',
    'medium.com': 'Medium',
    'apple.com': 'Apple',
    'npmjs.com': 'npm',
  };
  if (known[host]) return known[host];
  const parts = host.split('.');
  const main = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  return main.charAt(0).toUpperCase() + main.slice(1);
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const t of tags) {
    const clean = t.trim().replace(/^#/, '').toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result.slice(0, 12);
}

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'si',
  'igsh',
  'ref_src',
]);

export function stripTrackingParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (key.toLowerCase().startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function isAudioFile(
  mimeType?: string | null,
  fileName?: string | null
): boolean {
  if (mimeType?.toLowerCase().startsWith('audio/')) return true;
  return /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(fileName || '');
}

export function isVideoFile(
  mimeType?: string | null,
  fileName?: string | null
): boolean {
  if (mimeType?.toLowerCase().startsWith('video/')) return true;
  return /\.(mp4|mov|webm|m4v|mkv)$/i.test(fileName || '');
}
