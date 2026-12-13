'use client';

import {
  Code2,
  FileText,
  Globe,
  Image as ImageIcon,
  Inbox,
  Link2,
  Search,
  Settings,
  StickyNote,
  UploadCloud,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { detectTextKind } from '@/lib/detect';
import {
  createGuestFileItem,
  createGuestTextItem,
  deleteGuestItem,
  listGuestItems,
  updateGuestItem,
} from '@/lib/guest-store';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { ItemKind, TrayItem } from '@/lib/types';
import { Composer } from './Composer';
import { ItemCard } from './ItemCard';
import { LightboxModal } from './LightboxModal';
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
  const [shareItem, setShareItem] = useState<TrayItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{
    src: string;
    title: string | null;
    downloadHref: string;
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

  // Live sync: Guest IndexedDB, SSE in Local Mode, Postgres Realtime in Supabase Mode
  useEffect(() => {
    if (mode === 'guest') {
      listGuestItems()
        .then((guestItems) => setItems(guestItems))
        .catch(() => {});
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
    async (content: string, tags: string[] = []) => {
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
        const item = await createGuestTextItem(content, tags, enrichedMeta);
        setItems((prev) => [item, ...prev]);
        pushToast('Saved to Tray');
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
      setItems((prev) => [data.item, ...prev.filter((i) => i.id !== data.item.id)]);
      pushToast('Saved to Tray');
    },
    [pushToast]
  );

  const handleUploadFiles = useCallback(
    async (files: File[], tags: string[] = []) => {
      if (mode === 'guest') {
        const created: TrayItem[] = [];
        for (const f of files) {
          created.push(await createGuestFileItem(f, tags));
        }
        setItems((prev) => [...created, ...prev]);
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
    [pushToast]
  );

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
        setShareItem(null);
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

  const hasFilters = onlyPublic || kindFilter !== 'all' || activeTag !== null;

  return (
    <div className="min-h-screen overflow-x-hidden">
      {/* Centered Studio Header */}
      <header className="sticky top-0 z-30 border-b border-[#E6E1D6] bg-[#F7F5F0]/85 px-4 py-3 backdrop-blur-md sm:px-6 dark:border-[#2B2826] dark:bg-[#111010]/85">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setShowArchive(false);
              setOnlyPublic(false);
              setKindFilter('all');
              setActiveTag(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex shrink-0 items-center gap-2.5 rounded-lg transition hover:opacity-80"
          >
            <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-[#1C1917] text-[#F7F5F0] shadow-xs dark:bg-[#F5F2EB] dark:text-[#111010]">
              <Inbox className="h-4 w-4" />
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#D9532F] ring-2 ring-[#F7F5F0] dark:bg-[#F06449] dark:ring-[#111010]" />
            </div>
            <span className="font-display text-2xl leading-none tracking-tight text-[#1C1917] dark:text-[#F5F2EB]">
              Tray
            </span>
          </button>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes, code, links, files... (/)"
              className="w-full rounded-xl border border-[#E6E1D6] bg-[#FFFDF9] py-1.5 pr-8 pl-9 text-base text-[#1C1917] placeholder:text-[#A8A29E] transition focus:border-[#D9532F]/60 focus:outline-none sm:text-sm dark:border-[#2B2826] dark:bg-[#191817] dark:text-[#F5F2EB] dark:placeholder:text-[#78716C] dark:focus:border-[#F06449]/60"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#78716C] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {mode === 'guest' && (
            <Link
              href="/login"
              className="inline-flex h-9 shrink-0 items-center rounded-xl border border-[#E6E1D6] bg-[#FFFDF9] px-3 text-xs font-medium text-[#1C1917] transition hover:border-[#D9532F]/50 hover:text-[#D9532F] sm:h-8 dark:border-[#2B2826] dark:bg-[#191817] dark:text-[#F5F2EB] dark:hover:border-[#F06449]/50 dark:hover:text-[#F06449]"
            >
              Sign in
            </Link>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            title="Settings"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E6E1D6] bg-[#FFFDF9] text-[#78716C] transition active:scale-95 hover:bg-[#EFECE6] hover:text-[#1C1917] sm:h-8 sm:w-8 dark:border-[#2B2826] dark:bg-[#191817] dark:text-[#A8A29E] dark:hover:bg-[#252321] dark:hover:text-[#F5F2EB]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Centered Single-Column Main */}
      <main className="mx-auto max-w-3xl space-y-4 px-4 pt-5 pb-12 sm:px-6">
        {!showArchive ? (
          <Composer
            inputRef={composerRef}
            onCreateText={handleCreateText}
            onUploadFiles={handleUploadFiles}
            onToast={(t) => pushToast(t, 'info')}
          />
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              Viewing Archive
            </span>
            <button
              type="button"
              onClick={() => setShowArchive(false)}
              className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Back to Tray
            </button>
          </div>
        )}

        {/* Inline Filter Strip: Format Filters (left) + Public Visibility Toggle (right) */}
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setKindFilter('all')}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition active:scale-[0.97] sm:py-1 ${
                  kindFilter === 'all'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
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
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition active:scale-[0.97] sm:py-1 ${
                      active
                        ? 'bg-indigo-600 text-white dark:bg-indigo-500 dark:text-white'
                        : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {f.icon}
                    {f.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={onlyPublic}
              onClick={() => setOnlyPublic((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1.5 self-start rounded-full px-3 py-1.5 text-xs font-medium transition active:scale-[0.97] sm:self-auto sm:py-1 ${
                onlyPublic
                  ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-zinc-950'
                  : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Public only
              {publicCount > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    onlyPublic
                      ? 'bg-white/20 text-white dark:bg-zinc-950/20 dark:text-zinc-950'
                      : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {publicCount}
                </span>
              )}
            </button>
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
            {visibleItems.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
                onOpenShare={setShareItem}
                onOpenLightbox={(src, title, downloadHref) =>
                  setLightbox({ src, title, downloadHref })
                }
                onTagClick={(tag) => setActiveTag(tag)}
                onToast={(t) => pushToast(t)}
              />
            ))}
          </div>
        )}
      </main>

      {/* Global Drag & Drop Overlay */}
      {dragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-6 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-indigo-400 bg-white/95 px-10 py-12 text-center shadow-2xl dark:bg-zinc-900/95">
            <UploadCloud className="h-10 w-10 text-indigo-500" />
            <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Drop files or text into Tray
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Images, PDFs, snippets, and links are auto-detected
            </p>
          </div>
        </div>
      )}

      <ShareModal
        item={shareItem}
        onClose={() => setShareItem(null)}
        onUpdated={(updated) => {
          setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
          setShareItem(updated);
        }}
        onToast={(t) => pushToast(t)}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        mode={mode}
        userEmail={userEmail}
        showArchive={showArchive}
        archiveCount={archiveCount}
        onToggleArchive={() => setShowArchive((v) => !v)}
        onSignOut={handleSignOut}
      />

      <LightboxModal
        src={lightbox?.src ?? null}
        title={lightbox?.title}
        downloadHref={lightbox?.downloadHref}
        onClose={() => setLightbox(null)}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
