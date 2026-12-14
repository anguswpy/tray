'use client';

import {
  Archive,
  Code2,
  FileText,
  Globe,
  Image as ImageIcon,
  Inbox,
  Link2,
  Radio,
  Search,
  Settings,
  StickyNote,
  UploadCloud,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { detectTextKind } from '@/lib/detect';
import {
  clearGuestAll,
  createGuestFileItem,
  createGuestTextItem,
  deleteGuestItem,
  getGuestBlob,
  getGuestNonSeedItems,
  listGuestItems,
  resetGuestToExamples,
  updateGuestItem,
} from '@/lib/guest-store';
import { useNearby } from '@/hooks/useNearby';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { extractTableMarkdownFromClipboard } from '@/lib/table-paste';
import type { ItemKind, TrayItem } from '@/lib/types';
import { createSingleFileZip } from '@/lib/zip';
import { Composer } from './Composer';
import { ImageToolsModal } from './ImageToolsModal';
import { ItemCard } from './ItemCard';
import { LightboxModal } from './LightboxModal';
import { MetadataModal } from './MetadataModal';
import { PdfToolsModal } from './PdfToolsModal';
import { SettingsModal } from './SettingsModal';
import { ShareModal } from './ShareModal';
import { ToastContainer, type ToastMessage } from './ToastContainer';

export function TrayApp({
  initialItems,
  mode,
  userEmail,
}: {
  initialItems: TrayItem[];
  mode: 'local' | 'supabase' | 'guest';
  userEmail?: string | null;
}) {
  const [items, setItems] = useState<TrayItem[]>(initialItems);
  const [showArchive, setShowArchive] = useState(false);
  const [onlyPublic, setOnlyPublic] = useState(false);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<ItemKind | 'all'>('all');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [shareModal, setShareModal] = useState<{
    open: boolean;
    item: TrayItem | null;
    fileUrl: string | null;
    tab: 'link' | 'nearby';
  }>({ open: false, item: null, fileUrl: null, tab: 'link' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [metadataTarget, setMetadataTarget] = useState<{
    item: TrayItem;
    fileUrl: string | null;
  } | null>(null);
  const [imageToolsTarget, setImageToolsTarget] = useState<{
    item: TrayItem;
    fileUrl: string;
  } | null>(null);
  const [pdfToolsTarget, setPdfToolsTarget] = useState<{
    item: TrayItem;
    fileUrl: string;
  } | null>(null);
  const [nearbyOpen, setNearbyOpen] = useState(false);
  const [nearbyItem, setNearbyItem] = useState<{
    item: TrayItem;
    fileUrl: string | null;
  } | null>(null);
  const [guestImportCount, setGuestImportCount] = useState(0);
  const [importingGuest, setImportingGuest] = useState(false);
  const [lightbox, setLightbox] = useState<{
    src: string;
    title: string | null;
    downloadHref: string;
    kind?: TrayItem['kind'];
    mimeType?: string | null;
  } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const searchRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const dragCounter = useRef(0);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, text, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
    },
    []
  );

  const refreshItems = useCallback(async () => {
    try {
      const res = await fetch('/api/items?view=active', { cache: 'no-store' });
      const resArch = await fetch('/api/items?view=archive', { cache: 'no-store' });
      if (!res.ok || !resArch.ok) return;
      const activeData = await res.json();
      const archData = await resArch.json();
      setItems([...(activeData.items || []), ...(archData.items || [])]);
    } catch {
      // ignore transient network errors
    }
  }, []);

  const notifyGuestSync = useCallback(() => {
    if (mode !== 'guest' || typeof BroadcastChannel === 'undefined') return;
    try {
      const ch = new BroadcastChannel('tray-guest-sync');
      ch.postMessage('changed');
      ch.close();
    } catch {
      // ignore
    }
  }, [mode]);

  // Live sync: Guest BroadcastChannel + IndexedDB, SSE in Local Mode, Postgres Realtime in Supabase Mode
  useEffect(() => {
    if (mode === 'guest') {
      listGuestItems()
        .then((guestItems) => setItems(guestItems))
        .catch(() => {});

      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('tray-guest-sync');
        ch.onmessage = () => {
          listGuestItems()
            .then((guestItems) => setItems(guestItems))
            .catch(() => {});
        };
        return () => ch.close();
      }
      return;
    }

    if (mode === 'local') {
      const es = new EventSource('/api/events');
      es.addEventListener('change', () => {
        refreshItems();
      });
      return () => es.close();
    }

    const supabase = createSupabaseBrowserClient();
    getGuestNonSeedItems()
      .then((list) => setGuestImportCount(list.length))
      .catch(() => {});
    const channel = supabase
      .channel('tray_items_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tray_items' },
        () => {
          refreshItems();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [mode, refreshItems]);

  const handleCreateText = useCallback(
    async (
      content: string,
      tags: string[] = [],
      options?: { pinned?: boolean; openShare?: boolean }
    ) => {
      if (mode === 'guest') {
        let enrichedMeta = null;
        const detected = detectTextKind(content);
        if (detected.kind === 'link' && detected.url) {
          try {
            const res = await fetch('/api/link-preview', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: detected.url }),
            });
            if (res.ok) {
              const data = await res.json();
              enrichedMeta = data.urlMeta ?? null;
            }
          } catch {
            // fallback to base meta
          }
        }
        let item = await createGuestTextItem(content, tags, enrichedMeta);
        if (options?.pinned) {
          await updateGuestItem(item.id, { pinned: true });
          item = { ...item, pinned: true };
        }
        setItems((prev) => [item, ...prev]);
        notifyGuestSync();
        pushToast(options?.pinned ? 'Pinned to Tray' : 'Saved to Tray');
        if (options?.openShare) {
          setShareModal({ open: true, item, fileUrl: null, tab: 'link' });
        }
        return;
      }

      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, tags }),
      });
      if (!res.ok) {
        pushToast('Failed to save item', 'error');
        return;
      }
      const data = await res.json();
      let created: TrayItem = data.item;
      if (options?.pinned) {
        await fetch(`/api/items/${created.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pinned: true }),
        });
        created = { ...created, pinned: true };
      }
      setItems((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
      pushToast(options?.pinned ? 'Pinned to Tray' : 'Saved to Tray');
      if (options?.openShare) {
        setShareModal({ open: true, item: created, fileUrl: null, tab: 'link' });
      }
    },
    [pushToast]
  );

  const handleQuickShareText = useCallback(
    async (content: string, tags: string[] = []) => {
      if (mode === 'guest') {
        setDraftNearbyText(content);
        setShareModal({ open: true, item: null, fileUrl: null, tab: 'nearby' });
        pushToast('Ready to share via Nearby');
        return;
      }

      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, tags }),
      });
      if (!res.ok) {
        pushToast('Failed to create share link', 'error');
        return;
      }
      const data = await res.json();
      const created: TrayItem = data.item;

      await fetch(`/api/items/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived: true }),
      });

      const shareRes = await fetch(`/api/items/${created.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: true,
          expiresIn: '24h',
          burnAfterView: false,
        }),
      });

      const sharedItem: TrayItem = shareRes.ok
        ? { ...(await shareRes.json()).item, archived: true }
        : { ...created, archived: true };

      setItems((prev) => [sharedItem, ...prev.filter((i) => i.id !== sharedItem.id)]);
      setShareModal({ open: true, item: sharedItem, fileUrl: null, tab: 'link' });
    },
    [mode, pushToast]
  );

  const handleUploadFiles = useCallback(
    async (files: File[], tags: string[] = []) => {
      if (mode === 'guest') {
        const created: TrayItem[] = [];
        for (const f of files) {
          created.push(await createGuestFileItem(f, tags));
        }
        setItems((prev) => [...created, ...prev]);
        notifyGuestSync();
        pushToast(
          created.length > 1
            ? `Uploaded ${created.length} files`
            : `Uploaded ${created[0].fileName || 'file'}`
        );
        return;
      }

      const formData = new FormData();
      for (const f of files) {
        formData.append('file', f);
      }
      if (tags.length > 0) {
        formData.append('tags', tags.join(','));
      }
      const res = await fetch('/api/items', {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        pushToast('File upload failed', 'error');
        return;
      }
      const data = await res.json();
      const created: TrayItem[] = data.items || [data.item];
      setItems((prev) => {
        const ids = new Set(created.map((c) => c.id));
        return [...created, ...prev.filter((i) => !ids.has(i.id))];
      });
      pushToast(
        created.length > 1
          ? `Uploaded ${created.length} files`
          : `Uploaded ${created[0].fileName || 'file'}`
      );
    },
    [pushToast]
  );

  const handleUpdate = useCallback(
    async (id: string, patch: Partial<TrayItem>) => {
      if (mode === 'guest') {
        const updated = await updateGuestItem(id, patch);
        if (updated) {
          setItems((prev) => prev.map((i) => (i.id === id ? updated : i)));
          notifyGuestSync();
          if (patch.pinned !== undefined) {
            pushToast(patch.pinned ? 'Pinned to top' : 'Unpinned');
          } else if (patch.archived !== undefined) {
            pushToast(patch.archived ? 'Moved to Archive' : 'Restored to Tray');
          }
        }
        return;
      }

      const res = await fetch(`/api/items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        pushToast('Failed to update item', 'error');
        return;
      }
      const data = await res.json();
      setItems((prev) => prev.map((i) => (i.id === id ? data.item : i)));
      if (patch.pinned !== undefined) {
        pushToast(patch.pinned ? 'Pinned to top' : 'Unpinned');
      } else if (patch.archived !== undefined) {
        pushToast(patch.archived ? 'Moved to Archive' : 'Restored to Tray');
      }
    },
    [pushToast]
  );

  const handleDelete = useCallback(
    async (id: string) => {
      if (mode === 'guest') {
        await deleteGuestItem(id);
        setItems((prev) => prev.filter((i) => i.id !== id));
        notifyGuestSync();
        pushToast('Item deleted');
        return;
      }

      const res = await fetch(`/api/items/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        pushToast('Failed to delete item', 'error');
        return;
      }
      setItems((prev) => prev.filter((i) => i.id !== id));
      pushToast('Item deleted');
    },
    [mode, pushToast]
  );

  const handleResetAll = useCallback(async () => {
    if (mode === 'guest') {
      const seeded = await resetGuestToExamples();
      setItems(seeded);
      notifyGuestSync();
    } else {
      const res = await fetch('/api/items?reseed=1', { method: 'DELETE' });
      if (!res.ok) {
        pushToast('Failed to reset items', 'error');
        return;
      }
      const data = await res.json();
      setItems(data.items || []);
    }
    setSearch('');
    setOnlyPublic(false);
    setKindFilter('all');
    setActiveTag(null);
    setShowArchive(false);
    localStorage.removeItem('tray-theme');
    localStorage.removeItem('tray-palette');
    document.documentElement.dataset.theme = 'studio';
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (prefersDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    setSettingsOpen(false);
    pushToast('Reset to starter examples');
  }, [mode, pushToast]);

  const handleZipFile = useCallback(
    async (item: TrayItem, fileUrl: string) => {
      try {
        const res = await fetch(fileUrl);
        const buf = new Uint8Array(await res.arrayBuffer());
        const zipBlob = createSingleFileZip(item.fileName || 'file', buf);
        const zipName = `${(item.fileName || 'file').replace(/\.[^.]+$/, '')}.zip`;
        const zipFile = new File([zipBlob], zipName, { type: 'application/zip' });
        await handleUploadFiles([zipFile], item.tags);
      } catch {
        pushToast('Failed to create .zip', 'error');
      }
    },
    [handleUploadFiles, pushToast]
  );

  const handleImportGuestToCloud = useCallback(async () => {
    setImportingGuest(true);
    try {
      const guestItems = await getGuestNonSeedItems();
      for (const g of guestItems) {
        if (g.filePath) {
          const blob = await getGuestBlob(g.id);
          if (blob) {
            const file = new File([blob], g.fileName || 'file', {
              type: g.mimeType || 'application/octet-stream',
            });
            await handleUploadFiles([file], g.tags);
          }
        } else if (g.content) {
          await handleCreateText(g.content, g.tags);
        }
      }
      await clearGuestAll();
      setGuestImportCount(0);
      pushToast(`Imported ${guestItems.length} item(s) to Cloud`);
    } catch {
      pushToast('Failed to import some items', 'error');
    } finally {
      setImportingGuest(false);
    }
  }, [handleCreateText, handleUploadFiles, pushToast]);

  // Global clipboard paste (Cmd/Ctrl+V)
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      const dt = e.clipboardData;
      if (!dt) return;

      // If focused in an input/textarea, let Composer's onPaste handle tables/text
      if (!isEditable) {
        const tableMd = extractTableMarkdownFromClipboard(dt);
        if (tableMd) {
          e.preventDefault();
          await handleCreateText(tableMd);
          return;
        }
      }

      const files: File[] = [];
      for (const item of Array.from(dt.items || [])) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }

      if (files.length > 0) {
        e.preventDefault();
        await handleUploadFiles(files);
        return;
      }

      if (isEditable) return;

      const text = dt.getData('text/plain');
      if (text && text.trim()) {
        e.preventDefault();
        await handleCreateText(text);
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleCreateText, handleUploadFiles]);

  // Global drag-and-drop
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current += 1;
      setDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current -= 1;
      if (dragCounter.current <= 0) {
        dragCounter.current = 0;
        setDragging(false);
      }
    };
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length > 0) {
        await handleUploadFiles(files);
        return;
      }
      const text = e.dataTransfer?.getData('text/plain');
      if (text && text.trim()) {
        await handleCreateText(text);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleCreateText, handleUploadFiles]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setShareModal((s) => ({ ...s, open: false }));
        setSettingsOpen(false);
        setLightbox(null);
        if (isEditable) (target as HTMLElement).blur();
        return;
      }

      if (isEditable) return;

      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setShowArchive(false);
        composerRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const publicCount = useMemo(
    () => items.filter((i) => !i.archived && i.shareEnabled).length,
    [items]
  );
  const archiveCount = useMemo(
    () => items.filter((i) => i.archived).length,
    [items]
  );

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (!item.archived) {
        for (const t of item.tags) set.add(t);
      }
    }
    return Array.from(set).sort();
  }, [items]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => {
        if (showArchive) {
          if (!item.archived) return false;
        } else {
          if (item.archived) return false;
        }

        if (onlyPublic && !item.shareEnabled) return false;

        if (kindFilter !== 'all') {
          if (kindFilter === 'markdown') {
            if (item.kind !== 'markdown' && item.kind !== 'text') return false;
          } else if (kindFilter === 'file') {
            if (item.kind !== 'file' && item.kind !== 'pdf') return false;
          } else if (item.kind !== kindFilter) {
            return false;
          }
        }

        if (activeTag && !item.tags.includes(activeTag)) return false;

        if (q) {
          const hay = [
            item.title ?? '',
            item.content ?? '',
            item.fileName ?? '',
            item.url ?? '',
            ...item.tags,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [items, showArchive, onlyPublic, kindFilter, activeTag, search]);

  const handleSignOut =
    mode === 'supabase'
      ? async () => {
          const supabase = createSupabaseBrowserClient();
          await supabase.auth.signOut();
          window.location.href = '/login';
        }
      : undefined;

  const typeFilters: { id: ItemKind | 'all'; label: string; icon: React.ReactNode }[] = [
    { id: 'markdown', label: 'Notes', icon: <StickyNote className="h-3.5 w-3.5" /> },
    { id: 'code', label: 'Code', icon: <Code2 className="h-3.5 w-3.5" /> },
    { id: 'link', label: 'Links', icon: <Link2 className="h-3.5 w-3.5" /> },
    { id: 'image', label: 'Images', icon: <ImageIcon className="h-3.5 w-3.5" /> },
    { id: 'file', label: 'Files', icon: <FileText className="h-3.5 w-3.5" /> },
  ];

  const nearby = useNearby({
    onReceiveText: async (_title, text) => {
      await handleCreateText(text);
    },
    onReceiveFile: async (file) => {
      await handleUploadFiles([file]);
    },
    onToast: (t) => pushToast(t),
  });

  const [draftNearbyText, setDraftNearbyText] = useState('');
  const hasFilters = onlyPublic || kindFilter !== 'all' || activeTag !== null;

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen overflow-x-hidden">
      {/* Centered Studio Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--tray-border)] bg-[var(--tray-bg)]/85 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2.5 sm:flex-nowrap sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setShowArchive(false);
              setOnlyPublic(false);
              setKindFilter('all');
              setActiveTag(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="order-1 flex shrink-0 items-center gap-2.5 rounded-lg transition hover:opacity-80"
          >
            <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--tray-ink)] text-[var(--tray-bg)] shadow-xs">
              <Inbox className="h-4 w-4" />
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[var(--tray-accent)] ring-2 ring-[var(--tray-bg)]" />
            </div>
            <span className="font-display text-2xl leading-none tracking-tight text-[var(--tray-ink)]">
              Tray
            </span>
          </button>

          <div className="relative order-3 w-full sm:order-2 sm:w-auto sm:flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--tray-muted)]" />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes, code, links, files... (/)"
              className="w-full rounded-xl border border-[var(--tray-border)] bg-[var(--tray-surface)] py-1.5 pr-8 pl-9 text-base text-[var(--tray-ink)] placeholder:text-[var(--tray-muted)]/70 transition focus:border-[var(--tray-accent)] focus:outline-none sm:text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--tray-muted)] hover:text-[var(--tray-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="order-2 flex shrink-0 items-center gap-2 sm:order-3">
            {mode === 'guest' && (
              <Link
                href="/login"
                className="inline-flex h-9 shrink-0 items-center rounded-xl border border-[var(--tray-border)] bg-[var(--tray-surface)] px-3 text-xs font-medium text-[var(--tray-ink)] transition hover:border-[var(--tray-accent)] hover:text-[var(--tray-accent)] sm:h-8"
              >
                Sign in
              </Link>
            )}

            <button
              type="button"
              onClick={() => {
                setDraftNearbyText('');
                setShareModal({ open: true, item: null, fileUrl: null, tab: 'nearby' });
              }}
              aria-label="Nearby Drop"
              title="Nearby Drop (AirDrop)"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-surface)] px-2.5 text-xs font-medium text-[var(--tray-ink)] transition active:scale-95 hover:border-[var(--tray-accent)] hover:text-[var(--tray-accent)] sm:h-8"
            >
              <Radio className="h-3.5 w-3.5 text-[var(--tray-accent)]" />
              <span className="hidden sm:inline">Nearby</span>
              {nearby.peers.length > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500/15 px-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {nearby.peers.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
              title="Settings"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--tray-border)] bg-[var(--tray-surface)] text-[var(--tray-muted)] transition active:scale-95 hover:bg-[var(--tray-surface-2)] hover:text-[var(--tray-ink)] sm:h-8 sm:w-8"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Centered Single-Column Main */}
      <main className="mx-auto max-w-3xl space-y-4 px-4 pt-5 pb-12 sm:px-6">
        {/* Guest -> Cloud Import Banner */}
        {mode === 'supabase' && guestImportCount > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--tray-accent)]/40 bg-[var(--tray-surface)] px-4 py-2.5 text-xs">
            <span className="text-[var(--tray-ink)]">
              Found <strong>{guestImportCount}</strong> local item{guestImportCount === 1 ? '' : 's'} from Guest Mode.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setGuestImportCount(0)}
                className="text-[var(--tray-muted)] hover:text-[var(--tray-ink)]"
              >
                Dismiss
              </button>
              <button
                type="button"
                disabled={importingGuest}
                onClick={handleImportGuestToCloud}
                className="rounded-lg bg-[var(--tray-accent)] px-2.5 py-1 font-medium text-[var(--tray-accent-fg)] hover:bg-[var(--tray-accent-hover)] disabled:opacity-60"
              >
                {importingGuest ? 'Importing...' : 'Import to Cloud'}
              </button>
            </div>
          </div>
        )}

        <Composer
          inputRef={composerRef}
          onCreateText={handleCreateText}
          onUploadFiles={handleUploadFiles}
          onQuickShareText={handleQuickShareText}
          onSendNearbyText={(text) => {
            setDraftNearbyText(text);
            setShareModal({ open: true, item: null, fileUrl: null, tab: 'nearby' });
          }}
          onToast={(t) => pushToast(t, 'info')}
        />

        {/* Inline Filter Strip: Format Filters (left) + Public Visibility Toggle (right) */}
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setKindFilter('all')}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors duration-150 active:scale-[0.97] sm:py-1 ${
                  kindFilter === 'all'
                    ? 'border-transparent bg-[var(--tray-ink)] text-[var(--tray-bg)] shadow-xs'
                    : 'border-[var(--tray-border)] bg-[var(--tray-surface)] text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
                }`}
              >
                All
              </button>

              {typeFilters.map((f) => {
                const active = kindFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setKindFilter(active ? 'all' : f.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors duration-150 active:scale-[0.97] sm:py-1 ${
                      active
                        ? 'border-transparent bg-[var(--tray-ink)] text-[var(--tray-bg)] shadow-xs'
                        : 'border-[var(--tray-border)] bg-[var(--tray-surface)] text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
                    }`}
                  >
                    {f.icon}
                    {f.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 self-start sm:self-auto">
              <button
                type="button"
                role="switch"
                aria-checked={onlyPublic}
                onClick={() => setOnlyPublic((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition active:scale-[0.97] sm:py-1 ${
                  onlyPublic
                    ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-zinc-950'
                    : 'border border-[var(--tray-border)] bg-[var(--tray-surface)] text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Public only
                {publicCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] ${
                      onlyPublic
                        ? 'bg-white/20 text-white dark:bg-zinc-950/20 dark:text-zinc-950'
                        : 'bg-[var(--tray-surface-2)] text-[var(--tray-ink)]'
                    }`}
                  >
                    {publicCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={showArchive}
                onClick={() => setShowArchive((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition active:scale-[0.97] sm:py-1 ${
                  showArchive
                    ? 'bg-[var(--tray-ink)] text-[var(--tray-bg)] shadow-xs'
                    : 'border border-[var(--tray-border)] bg-[var(--tray-surface)] text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
                }`}
              >
                <Archive className="h-3.5 w-3.5" />
                Archive
                {archiveCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] ${
                      showArchive
                        ? 'bg-white/20 text-[var(--tray-bg)]'
                        : 'bg-[var(--tray-surface-2)] text-[var(--tray-ink)]'
                    }`}
                  >
                    {archiveCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {allTags.map((tag) => {
                const active = activeTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTag(active ? null : tag)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] transition ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'border border-zinc-200 bg-white/70 text-zinc-500 hover:border-zinc-300 hover:text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setOnlyPublic(false);
                    setKindFilter('all');
                    setActiveTag(null);
                  }}
                  className="ml-1 text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </div>

        {/* Items Feed */}
        {visibleItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-200 bg-white/50 p-10 text-center dark:border-zinc-800 dark:bg-zinc-900/40">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {search || hasFilters
                ? 'No matching items'
                : showArchive
                ? 'Archive is empty'
                : 'Your Tray is empty'}
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {!showArchive
                ? 'Paste a screenshot (⌘V), drop a file, or type a quick note above.'
                : 'Items you archive will appear here.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <AnimatePresence initial={false}>
              {visibleItems.map((item) => (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                >
                  <ItemCard
                    item={item}
                    mode={mode}
                    onUpdate={handleUpdate}
                    onDelete={handleDelete}
                    onOpenShare={(it) =>
                      setShareModal({ open: true, item: it, fileUrl: null, tab: 'link' })
                    }
                    onOpenLightbox={(src, title, downloadHref, kind, mimeType) =>
                      setLightbox({ src, title, downloadHref, kind, mimeType })
                    }
                    onOpenMetadata={(it, url) => setMetadataTarget({ item: it, fileUrl: url })}
                    onOpenImageTools={(it, url) => setImageToolsTarget({ item: it, fileUrl: url })}
                    onOpenPdfTools={(it, url) => setPdfToolsTarget({ item: it, fileUrl: url })}
                    onZipFile={handleZipFile}
                    onTagClick={(tag) => setActiveTag(tag)}
                    onToast={(t) => pushToast(t)}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </main>

      {/* Global Drag & Drop Overlay */}
      <AnimatePresence>
        {dragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-[var(--tray-accent)] bg-[var(--tray-surface)]/95 px-10 py-12 text-center shadow-2xl"
            >
              <UploadCloud className="h-10 w-10 text-[var(--tray-accent)]" />
              <p className="text-base font-semibold text-[var(--tray-ink)]">
                Drop files or text into Tray
              </p>
              <p className="text-xs text-[var(--tray-muted)]">
                Images, PDFs, snippets, and links are auto-detected
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ShareModal
        open={shareModal.open}
        item={shareModal.item}
        fileUrl={shareModal.fileUrl}
        initialTab={shareModal.tab}
        initialNearbyText={draftNearbyText}
        mode={mode}
        onClose={() => {
          setDraftNearbyText('');
          setShareModal((s) => ({ ...s, open: false }));
        }}
        onUpdated={(updated) => {
          setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
          setShareModal((s) => ({ ...s, item: updated }));
        }}
        onToast={(t) => pushToast(t)}
        nearby={nearby}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        mode={mode}
        userEmail={userEmail}
        onResetAll={handleResetAll}
        onSignOut={handleSignOut}
        deviceName={nearby.identity?.name ?? ''}
        onRenameDevice={nearby.renameDevice}
        onToast={(t) => pushToast(t)}
      />

      <MetadataModal
        item={metadataTarget?.item ?? null}
        fileUrl={metadataTarget?.fileUrl ?? null}
        onClose={() => setMetadataTarget(null)}
      />

      <ImageToolsModal
        item={imageToolsTarget?.item ?? null}
        fileUrl={imageToolsTarget?.fileUrl ?? null}
        onClose={() => setImageToolsTarget(null)}
        onSaveNew={(file) => handleUploadFiles([file])}
        onToast={(t) => pushToast(t)}
      />

      <PdfToolsModal
        item={pdfToolsTarget?.item ?? null}
        fileUrl={pdfToolsTarget?.fileUrl ?? null}
        onClose={() => setPdfToolsTarget(null)}
        onSaveNew={(file) => handleUploadFiles([file])}
        onToast={(t) => pushToast(t)}
      />

      <LightboxModal
        src={lightbox?.src ?? null}
        title={lightbox?.title}
        downloadHref={lightbox?.downloadHref}
        kind={lightbox?.kind}
        mimeType={lightbox?.mimeType}
        onClose={() => setLightbox(null)}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      <AnimatePresence>
        {nearby.incomingOffer && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="fixed inset-x-4 bottom-4 z-50 rounded-2xl border border-[var(--tray-border)] bg-[var(--tray-surface)] p-4 shadow-2xl sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-80"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--tray-accent)]/15 text-[var(--tray-accent)]">
                <Radio className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[var(--tray-ink)]">
                  Nearby Drop from {nearby.incomingOffer.fromName}
                </p>
                <p className="mt-0.5 truncate text-xs text-[var(--tray-muted)]">
                  {nearby.incomingOffer.kind === 'file'
                    ? nearby.incomingOffer.fileName || 'File'
                    : nearby.incomingOffer.title || 'Note'}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => nearby.acceptIncoming()}
                    className="rounded-lg bg-[var(--tray-accent)] px-3 py-1.5 text-xs font-medium text-[var(--tray-accent-fg)] hover:bg-[var(--tray-accent-hover)]"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => nearby.declineIncoming()}
                    className="rounded-lg border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-1.5 text-xs font-medium text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
