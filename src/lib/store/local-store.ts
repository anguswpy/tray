import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { computeExpiryIso, detectFileKind, detectTextKind, normalizeTags } from '@/lib/detect';
import { enrichUrlMeta } from '@/lib/link-preview';
import type {
  CreateTextItemInput,
  ItemListFilter,
  PublicShareResponse,
  ShareConfigInput,
  TrayItem,
  UpdateItemInput,
} from '@/lib/types';
import type { FilePayload, TrayStore } from './types';

type StoredTrayItem = TrayItem & { sharePasswordHash?: string | null };

function hashSharePassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifySharePassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'tray-data')
  : path.join(process.cwd(), '.tray-data');
const ITEMS_FILE = path.join(DATA_DIR, 'items.json');
const FILES_DIR = path.join(DATA_DIR, 'files');

const globalForTray = globalThis as unknown as {
  __trayEmitter?: EventEmitter;
  __trayTickets?: Map<string, { token: string; expiresAt: number }>;
};

export const localEventsEmitter: EventEmitter =
  globalForTray.__trayEmitter ?? (globalForTray.__trayEmitter = new EventEmitter());

const downloadTickets: Map<string, { token: string; expiresAt: number }> =
  globalForTray.__trayTickets ?? (globalForTray.__trayTickets = new Map());

function emitChange(reason: string) {
  localEventsEmitter.emit('change', { reason, at: new Date().toISOString() });
}

function makeShareToken(): string {
  return randomBytes(8).toString('base64url').slice(0, 10);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
}

function buildSeedItems(): TrayItem[] {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now - offsetMs).toISOString();
  return [
    {
      id: 'seed-welcome-note',
      userId: 'local-user',
      kind: 'markdown',
      title: 'Welcome to Tray',
      content:
        '# Welcome to Tray\nYour personal cross-device scratchpad & file drop.\n\n- Press `Cmd/Ctrl+V` anywhere to paste text, links, or screenshots\n- Drag & drop any file or PDF onto the window\n- Click **Share** on any item for a public link + QR code\n- [x] Instant local mode active',
      language: null,
      url: null,
      urlMeta: null,
      filePath: null,
      fileName: null,
      fileSize: null,
      mimeType: null,
      tags: ['welcome', 'tips'],
      pinned: true,
      archived: false,
      shareEnabled: false,
      shareToken: null,
      shareExpiresAt: null,
      shareBurnAfterView: false,
      shareViews: 0,
      shareBurnedAt: null,
      createdAt: iso(1000 * 60 * 60 * 3),
      updatedAt: iso(1000 * 60 * 60 * 3),
    },
    {
      id: 'seed-code-snippet',
      userId: 'local-user',
      kind: 'code',
      title: 'Clipboard helper snippet',
      content: `export async function copyText(value: string): Promise<boolean> {\n  if (!navigator.clipboard) return false;\n  await navigator.clipboard.writeText(value);\n  return true;\n}`,
      language: 'typescript',
      url: null,
      urlMeta: null,
      filePath: null,
      fileName: null,
      fileSize: null,
      mimeType: null,
      tags: ['code', 'snippet'],
      pinned: false,
      archived: false,
      shareEnabled: false,
      shareToken: null,
      shareExpiresAt: null,
      shareBurnAfterView: false,
      shareViews: 0,
      shareBurnedAt: null,
      createdAt: iso(1000 * 60 * 45),
      updatedAt: iso(1000 * 60 * 45),
    },
    {
      id: 'seed-link-bookmark',
      userId: 'local-user',
      kind: 'link',
      title: 'nextjs.org/docs',
      content: 'https://nextjs.org/docs',
      language: null,
      url: 'https://nextjs.org/docs',
      urlMeta: {
        hostname: 'nextjs.org',
        pathname: '/docs',
        protocol: 'https',
      },
      filePath: null,
      fileName: null,
      fileSize: null,
      mimeType: null,
      tags: ['docs'],
      pinned: false,
      archived: false,
      shareEnabled: false,
      shareToken: null,
      shareExpiresAt: null,
      shareBurnAfterView: false,
      shareViews: 0,
      shareBurnedAt: null,
      createdAt: iso(1000 * 60 * 20),
      updatedAt: iso(1000 * 60 * 20),
    },
    {
      id: 'seed-shared-note',
      userId: 'local-user',
      kind: 'text',
      title: 'Wi-Fi & Studio Check-in',
      content:
        'Studio Wi-Fi: TrayGuest-5G\nDoor code: 4829#\nFeel free to scan the QR code or open the public link.',
      language: null,
      url: null,
      urlMeta: null,
      filePath: null,
      fileName: null,
      fileSize: null,
      mimeType: null,
      tags: ['shared'],
      pinned: false,
      archived: false,
      shareEnabled: true,
      shareToken: 'demo-share',
      shareExpiresAt: null,
      shareBurnAfterView: false,
      shareViews: 2,
      shareBurnedAt: null,
      createdAt: iso(1000 * 60 * 5),
      updatedAt: iso(1000 * 60 * 5),
    },
  ];
}

async function ensureStorage(): Promise<void> {
  await fs.mkdir(FILES_DIR, { recursive: true });
  try {
    await fs.access(ITEMS_FILE);
  } catch {
    const seeded = buildSeedItems();
    await fs.writeFile(ITEMS_FILE, JSON.stringify(seeded, null, 2), 'utf8');
  }
}

async function readAllItems(): Promise<TrayItem[]> {
  await ensureStorage();
  const raw = await fs.readFile(ITEMS_FILE, 'utf8');
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAllItems(items: TrayItem[]): Promise<void> {
  await ensureStorage();
  await fs.writeFile(ITEMS_FILE, JSON.stringify(items, null, 2), 'utf8');
}

function sortItems(items: TrayItem[]): TrayItem[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= Date.now();
}

export const localStore: TrayStore = {
  async listItems(_userId, filter?: ItemListFilter): Promise<TrayItem[]> {
    const items = await readAllItems();
    const view = filter?.view ?? 'active';
    const q = filter?.q?.trim().toLowerCase() || '';
    const tag = filter?.tag?.trim().toLowerCase() || '';
    const kind = filter?.kind ?? 'all';

    const filtered = items.filter((item) => {
      if (view === 'archive') {
        if (!item.archived) return false;
      } else if (view === 'shared') {
        if (item.archived || !item.shareEnabled) return false;
      } else {
        if (item.archived) return false;
      }

      if (kind !== 'all' && item.kind !== kind) return false;
      if (tag && !item.tags.includes(tag)) return false;

      if (q) {
        const haystack = [
          item.title ?? '',
          item.content ?? '',
          item.fileName ?? '',
          item.url ?? '',
          ...item.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return sortItems(filtered);
  },

  async getItem(_userId, id: string): Promise<TrayItem | null> {
    const items = await readAllItems();
    return items.find((i) => i.id === id) ?? null;
  },

  async createTextItem(userId, input: CreateTextItemInput): Promise<TrayItem> {
    const items = await readAllItems();
    const detected = detectTextKind(input.content);
    const now = new Date().toISOString();

    let urlMeta = detected.urlMeta;
    let resolvedTitle = input.title?.trim() || detected.title;
    if (detected.kind === 'link' && detected.url && detected.urlMeta && !input.kind) {
      urlMeta = await enrichUrlMeta(detected.url, detected.urlMeta);
      if (!input.title?.trim() && urlMeta.title) {
        resolvedTitle = urlMeta.title;
      }
    }

    const item: TrayItem = {
      id: randomUUID(),
      userId,
      kind: input.kind ?? detected.kind,
      title: resolvedTitle,
      content: input.content,
      language: input.language ?? detected.language,
      url: detected.url,
      urlMeta,
      filePath: null,
      fileName: null,
      fileSize: null,
      mimeType: null,
      tags: normalizeTags([...(input.tags ?? []), ...detected.extractedTags]),
      pinned: false,
      archived: false,
      shareEnabled: false,
      shareToken: null,
      shareExpiresAt: null,
      shareBurnAfterView: false,
      shareViews: 0,
      shareBurnedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    items.unshift(item);
    await writeAllItems(items);
    emitChange('create');
    return item;
  },

  async createFileItem(userId, file, meta): Promise<TrayItem> {
    await ensureStorage();
    const items = await readAllItems();
    const id = randomUUID();
    const safeName = sanitizeFileName(file.fileName);
    const storedName = `${id}-${safeName}`;
    await fs.writeFile(path.join(FILES_DIR, storedName), file.buffer);

    const now = new Date().toISOString();
    const kind = detectFileKind(file.mimeType, file.fileName);

    const item: TrayItem = {
      id,
      userId,
      kind,
      title: meta?.title?.trim() || file.fileName,
      content: null,
      language: null,
      url: null,
      urlMeta: null,
      filePath: storedName,
      fileName: file.fileName,
      fileSize: file.size,
      mimeType: file.mimeType || 'application/octet-stream',
      tags: normalizeTags(meta?.tags ?? []),
      pinned: false,
      archived: false,
      shareEnabled: false,
      shareToken: null,
      shareExpiresAt: null,
      shareBurnAfterView: false,
      shareViews: 0,
      shareBurnedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    items.unshift(item);
    await writeAllItems(items);
    emitChange('create');
    return item;
  },

  async updateItem(_userId, id: string, input: UpdateItemInput): Promise<TrayItem | null> {
    const items = await readAllItems();
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) return null;

    const current = items[idx];
    let nextUrl = current.url;
    let nextUrlMeta = current.urlMeta;
    if (current.kind === 'link' && input.content) {
      const detected = detectTextKind(input.content);
      if (detected.kind === 'link' && detected.url && detected.urlMeta) {
        nextUrl = detected.url;
        nextUrlMeta = await enrichUrlMeta(detected.url, detected.urlMeta);
      }
    }

    const updated: TrayItem = {
      ...current,
      title: input.title !== undefined ? input.title : current.title,
      content: input.content !== undefined ? input.content : current.content,
      url: nextUrl,
      urlMeta: nextUrlMeta,
      tags: input.tags !== undefined ? normalizeTags(input.tags) : current.tags,
      pinned: input.pinned !== undefined ? input.pinned : current.pinned,
      archived: input.archived !== undefined ? input.archived : current.archived,
      language: input.language !== undefined ? input.language : current.language,
      updatedAt: new Date().toISOString(),
    };

    items[idx] = updated;
    await writeAllItems(items);
    emitChange('update');
    return updated;
  },

  async deleteItem(_userId, id: string): Promise<boolean> {
    const items = await readAllItems();
    const target = items.find((i) => i.id === id);
    if (!target) return false;

    if (target.filePath) {
      await fs.unlink(path.join(FILES_DIR, target.filePath)).catch(() => {});
    }

    await writeAllItems(items.filter((i) => i.id !== id));
    emitChange('delete');
    return true;
  },

  async updateShare(_userId, id: string, input: ShareConfigInput): Promise<TrayItem | null> {
    const items = await readAllItems();
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) return null;

    const current = items[idx];
    const slug = input.customSlug?.trim().toLowerCase();
    if (slug) {
      if (!/^[a-z0-9-]{3,32}$/.test(slug)) {
        throw new Error('Slug must be 3-32 lowercase letters, numbers, or hyphens');
      }
      if (items.some((i, j) => j !== idx && i.shareToken === slug)) {
        throw new Error('Slug already in use');
      }
    }

    const shouldGenerateToken =
      input.enabled && (!current.shareToken || input.regenerate);

    let nextPasswordHash = (current as StoredTrayItem).sharePasswordHash ?? null;
    if (input.password !== undefined) {
      nextPasswordHash =
        input.password && input.password.trim()
          ? hashSharePassword(input.password.trim())
          : null;
    }

    const updated: StoredTrayItem = {
      ...current,
      shareEnabled: input.enabled,
      shareToken: slug
        ? slug
        : input.enabled
        ? shouldGenerateToken
          ? makeShareToken()
          : current.shareToken
        : current.shareToken,
      shareExpiresAt:
        input.expiresIn !== undefined
          ? computeExpiryIso(input.expiresIn)
          : current.shareExpiresAt,
      shareBurnAfterView:
        input.burnAfterView !== undefined
          ? input.burnAfterView
          : current.shareBurnAfterView,
      shareBurnedAt: input.regenerate ? null : current.shareBurnedAt,
      shareViews: input.regenerate ? 0 : current.shareViews,
      sharePasswordHash: nextPasswordHash,
      sharePasswordProtected: Boolean(nextPasswordHash),
      updatedAt: new Date().toISOString(),
    };

    items[idx] = updated;
    await writeAllItems(items);
    emitChange('share');
    return updated;
  },

  async readFile(_userId, id: string): Promise<FilePayload | null> {
    const item = await this.getItem(_userId, id);
    if (!item || !item.filePath) return null;
    try {
      const buffer = await fs.readFile(path.join(FILES_DIR, item.filePath));
      return {
        buffer,
        fileName: item.fileName || 'download',
        mimeType: item.mimeType || 'application/octet-stream',
      };
    } catch {
      return null;
    }
  },

  async getPublicShare(token: string, countView = false): Promise<PublicShareResponse> {
    const items = await readAllItems();
    const idx = items.findIndex((i) => i.shareToken === token && i.shareEnabled);
    if (idx === -1) return { status: 'not_found' };

    const item = items[idx];
    if (isExpired(item.shareExpiresAt)) return { status: 'expired' };
    if (item.shareBurnedAt) return { status: 'burned' };

    if ((item as StoredTrayItem).sharePasswordHash) {
      return {
        status: 'requires_password',
        preview: {
          kind: item.kind,
          title: item.title,
          fileName: item.fileName,
          fileSize: item.fileSize,
          shareExpiresAt: item.shareExpiresAt,
        },
      };
    }

    if (item.shareBurnAfterView) {
      return {
        status: 'requires_reveal',
        preview: {
          kind: item.kind,
          title: item.title,
          fileName: item.fileName,
          fileSize: item.fileSize,
          shareExpiresAt: item.shareExpiresAt,
        },
      };
    }

    if (countView) {
      items[idx] = { ...item, shareViews: item.shareViews + 1 };
      await writeAllItems(items);
    }

    return {
      status: 'ready',
      item: {
        id: item.id,
        kind: item.kind,
        title: item.title,
        content: item.content,
        language: item.language,
        url: item.url,
        urlMeta: item.urlMeta,
        fileName: item.fileName,
        fileSize: item.fileSize,
        mimeType: item.mimeType,
        shareExpiresAt: item.shareExpiresAt,
        shareBurnAfterView: item.shareBurnAfterView,
        shareViews: countView ? item.shareViews + 1 : item.shareViews,
        createdAt: item.createdAt,
      },
    };
  },

  async revealBurnShare(token: string, password?: string): Promise<PublicShareResponse> {
    const items = await readAllItems();
    const idx = items.findIndex((i) => i.shareToken === token && i.shareEnabled);
    if (idx === -1) return { status: 'not_found' };

    const item = items[idx] as StoredTrayItem;
    if (isExpired(item.shareExpiresAt)) return { status: 'expired' };
    if (item.shareBurnedAt) return { status: 'burned' };

    if (item.sharePasswordHash) {
      if (!password || !verifySharePassword(password, item.sharePasswordHash)) {
        return {
          status: 'requires_password',
          preview: {
            kind: item.kind,
            title: item.title,
            fileName: item.fileName,
            fileSize: item.fileSize,
            shareExpiresAt: item.shareExpiresAt,
          },
        };
      }
    }

    const now = new Date().toISOString();
    const updated: StoredTrayItem = {
      ...item,
      shareBurnedAt: item.shareBurnAfterView ? now : item.shareBurnedAt,
      shareViews: item.shareViews + 1,
      updatedAt: now,
    };
    items[idx] = updated;
    await writeAllItems(items);
    emitChange('burn');

    let downloadTicket: string | undefined;
    if (updated.filePath) {
      downloadTicket = randomBytes(16).toString('hex');
      downloadTickets.set(downloadTicket, {
        token,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
    }

    return {
      status: 'ready',
      downloadTicket,
      item: {
        id: updated.id,
        kind: updated.kind,
        title: updated.title,
        content: updated.content,
        language: updated.language,
        url: updated.url,
        urlMeta: updated.urlMeta,
        fileName: updated.fileName,
        fileSize: updated.fileSize,
        mimeType: updated.mimeType,
        shareExpiresAt: updated.shareExpiresAt,
        shareBurnAfterView: updated.shareBurnAfterView,
        shareViews: updated.shareViews,
        createdAt: updated.createdAt,
      },
    };
  },

  async readPublicShareFile(
    token: string,
    ticket?: string | null
  ): Promise<FilePayload | null> {
    const items = await readAllItems();
    const item = items.find((i) => i.shareToken === token && i.shareEnabled);
    if (!item || !item.filePath || isExpired(item.shareExpiresAt)) return null;

    if ((item as StoredTrayItem).sharePasswordHash) {
      if (!ticket) return null;
      const ticketEntry = downloadTickets.get(ticket);
      if (!ticketEntry || ticketEntry.token !== token || ticketEntry.expiresAt < Date.now()) {
        return null;
      }
    }

    if (item.shareBurnAfterView) {
      if (!ticket) return null;
      const entry = downloadTickets.get(ticket);
      if (!entry || entry.token !== token || entry.expiresAt < Date.now()) {
        return null;
      }
    } else if (item.shareBurnedAt) {
      return null;
    }

    try {
      const buffer = await fs.readFile(path.join(FILES_DIR, item.filePath));
      return {
        buffer,
        fileName: item.fileName || 'download',
        mimeType: item.mimeType || 'application/octet-stream',
      };
    } catch {
      return null;
    }
  },
};
