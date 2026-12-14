'use client';

import { detectFileKind, detectTextKind, normalizeTags } from '@/lib/detect';
import type { TrayItem, UrlMeta } from '@/lib/types';

const DB_NAME = 'tray-guest-db';
const DB_VERSION = 1;
const ITEMS_STORE = 'items';
const FILES_STORE = 'files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ITEMS_STORE)) {
        db.createObjectStore(ITEMS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        db.createObjectStore(FILES_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function buildGuestSeedItems(): TrayItem[] {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now - offsetMs).toISOString();
  return [
    {
      id: 'guest-welcome',
      userId: 'guest',
      kind: 'markdown',
      title: 'Welcome to Tray',
      content:
        '# Welcome to Tray\nYour tactile desk scratchpad & file drop — ready immediately with zero sign-in.\n\n- Press `Cmd/Ctrl+V` anywhere to paste text, links, or screenshots\n- Drag & drop any file, image, or PDF onto the canvas\n- Sign in anytime from the header to sync across devices & create public links',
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
      createdAt: iso(1000 * 60 * 60 * 2),
      updatedAt: iso(1000 * 60 * 60 * 2),
    },
    {
      id: 'guest-snippet',
      userId: 'guest',
      kind: 'code',
      title: 'Quick clipboard helper',
      content: `export async function copyToClipboard(text: string) {\n  await navigator.clipboard.writeText(text);\n}`,
      language: 'typescript',
      url: null,
      urlMeta: null,
      filePath: null,
      fileName: null,
      fileSize: null,
      mimeType: null,
      tags: ['code'],
      pinned: false,
      archived: false,
      shareEnabled: false,
      shareToken: null,
      shareExpiresAt: null,
      shareBurnAfterView: false,
      shareViews: 0,
      shareBurnedAt: null,
      createdAt: iso(1000 * 60 * 25),
      updatedAt: iso(1000 * 60 * 25),
    },
  ];
}

export async function listGuestItems(): Promise<TrayItem[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ITEMS_STORE, 'readwrite');
    const store = tx.objectStore(ITEMS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as TrayItem[]) || [];
      if (items.length === 0 && !localStorage.getItem('tray-guest-seeded')) {
        const seeded = buildGuestSeedItems();
        for (const item of seeded) {
          store.put(item);
        }
        localStorage.setItem('tray-guest-seeded', '1');
        resolve(seeded);
        return;
      }
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function createGuestTextItem(
  content: string,
  tags: string[] = [],
  enrichedUrlMeta?: UrlMeta | null
): Promise<TrayItem> {
  const detected = detectTextKind(content);
  const now = new Date().toISOString();
  const urlMeta = enrichedUrlMeta ?? detected.urlMeta;
  const item: TrayItem = {
    id: crypto.randomUUID(),
    userId: 'guest',
    kind: detected.kind,
    title: urlMeta?.title || detected.title,
    content,
    language: detected.language,
    url: detected.url,
    urlMeta,
    filePath: null,
    fileName: null,
    fileSize: null,
    mimeType: null,
    tags: normalizeTags([...tags, ...detected.extractedTags]),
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

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ITEMS_STORE, 'readwrite');
    tx.objectStore(ITEMS_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return item;
}

export async function createGuestFileItem(
  file: File,
  tags: string[] = []
): Promise<TrayItem> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const kind = detectFileKind(file.type, file.name);
  const item: TrayItem = {
    id,
    userId: 'guest',
    kind,
    title: file.name,
    content: null,
    language: null,
    url: null,
    urlMeta: null,
    filePath: `guest-blob://${id}`,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || 'application/octet-stream',
    tags: normalizeTags(tags),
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

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([ITEMS_STORE, FILES_STORE], 'readwrite');
    tx.objectStore(FILES_STORE).put(file, id);
    tx.objectStore(ITEMS_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return item;
}

export async function updateGuestItem(
  id: string,
  patch: Partial<TrayItem>
): Promise<TrayItem | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ITEMS_STORE, 'readwrite');
    const store = tx.objectStore(ITEMS_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const current = getReq.result as TrayItem | undefined;
      if (!current) {
        resolve(null);
        return;
      }
      const updated: TrayItem = {
        ...current,
        ...patch,
        tags: patch.tags ? normalizeTags(patch.tags) : current.tags,
        updatedAt: new Date().toISOString(),
      };
      store.put(updated);
      resolve(updated);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function deleteGuestItem(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([ITEMS_STORE, FILES_STORE], 'readwrite');
    tx.objectStore(ITEMS_STORE).delete(id);
    tx.objectStore(FILES_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getGuestBlobUrl(id: string): Promise<string | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FILES_STORE, 'readonly');
    const req = tx.objectStore(FILES_STORE).get(id);
    req.onsuccess = () => {
      const blob = req.result as Blob | undefined;
      resolve(blob ? URL.createObjectURL(blob) : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function clearGuestAll(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([ITEMS_STORE, FILES_STORE], 'readwrite');
    tx.objectStore(ITEMS_STORE).clear();
    tx.objectStore(FILES_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  localStorage.setItem('tray-guest-seeded', '1');
}

export async function resetGuestToExamples(): Promise<TrayItem[]> {
  const db = await openDb();
  const seeded = buildGuestSeedItems();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([ITEMS_STORE, FILES_STORE], 'readwrite');
    const itemsStore = tx.objectStore(ITEMS_STORE);
    itemsStore.clear();
    tx.objectStore(FILES_STORE).clear();
    for (const item of seeded) {
      itemsStore.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  localStorage.setItem('tray-guest-seeded', '1');
  return seeded;
}

export async function getGuestNonSeedItems(): Promise<TrayItem[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ITEMS_STORE, 'readonly');
    const req = tx.objectStore(ITEMS_STORE).getAll();
    req.onsuccess = () => {
      const items = (req.result as TrayItem[]) || [];
      resolve(items.filter((i) => !i.id.startsWith('guest-')));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getGuestBlob(id: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FILES_STORE, 'readonly');
    const req = tx.objectStore(FILES_STORE).get(id);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}
