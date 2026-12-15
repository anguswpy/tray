'use client';

import {
  Archive,
  ArchiveRestore,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileText,
  Flame,
  Globe,
  Image as ImageIcon,
  Info,
  Link2,
  MoreHorizontal,
  Pencil,
  Pin,
  Share2,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  deriveSiteName,
  formatBytes,
  formatRelativeTime,
  isAudioFile,
  isVideoFile,
  stripTrackingParams,
} from '@/lib/detect';
import { getGuestBlobUrl } from '@/lib/guest-store';
import { renderMarkdownToHtml } from '@/lib/markdown';
import type { TrayItem } from '@/lib/types';

export function ItemCard({
  item,
  mode = 'local',
  onUpdate,
  onDelete,
  onOpenShare,
  onOpenLightbox,
  onOpenMetadata,
  onOpenImageTools,
  onOpenPdfTools,
  onZipFile,
  onTagClick,
  onToast,
  selected = false,
  selectionActive = false,
  onToggleSelect,
}: {
  item: TrayItem;
  mode?: 'local' | 'supabase' | 'guest';
  onUpdate: (id: string, patch: Partial<TrayItem>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenShare: (item: TrayItem) => void;
  onOpenLightbox: (
    src: string,
    title: string | null,
    downloadHref: string,
    kind?: TrayItem['kind'],
    mimeType?: string | null
  ) => void;
  onOpenMetadata: (item: TrayItem, fileUrl: string | null) => void;
  onOpenImageTools: (item: TrayItem, fileUrl: string) => void;
  onOpenPdfTools: (item: TrayItem, fileUrl: string) => void;
  onZipFile: (item: TrayItem, fileUrl: string) => Promise<void>;
  onTagClick: (tag: string) => void;
  onToast: (text: string) => void;
  selected?: boolean;
  selectionActive?: boolean;
  onToggleSelect?: (id: string, shiftKey: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);
  const [editing, setEditing] = useState(false);
  const [swipeX, setSwipeX] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number; locked: 'h' | 'v' | null } | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [draftTitle, setDraftTitle] = useState(item.title ?? '');
  const [draftContent, setDraftContent] = useState(item.content ?? '');
  const [draftTags, setDraftTags] = useState(item.tags.join(', '));
  const [guestUrl, setGuestUrl] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const updatePos = () => {
      const btn = buttonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const right = Math.max(8, window.innerWidth - rect.right);
      if (window.innerHeight - rect.bottom < 300) {
        setMenuPos({ bottom: window.innerHeight - rect.top + 6, right });
      } else {
        setMenuPos({ top: rect.bottom + 6, right });
      }
    };
    updatePos();

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [menuOpen]);

  // Live auto-save while editing (450ms debounce)
  useEffect(() => {
    if (!editing) return;
    const parsedTags = draftTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const titleChanged = (draftTitle.trim() || null) !== (item.title ?? null);
    const contentChanged =
      item.content !== null && draftContent !== item.content;
    const tagsChanged =
      parsedTags.join(',') !== item.tags.join(',');

    if (!titleChanged && !contentChanged && !tagsChanged) return;

    setSaveState('saving');
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      await onUpdate(item.id, {
        title: draftTitle.trim() || null,
        ...(item.content !== null ? { content: draftContent } : {}),
        tags: parsedTags,
      });
      setSaveState('saved');
    }, 450);

    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
  }, [editing, draftTitle, draftContent, draftTags, item.id, item.title, item.content, item.tags, onUpdate]);

  useEffect(() => {
    if (mode !== 'guest' || !item.filePath) return;
    let active = true;
    let createdUrl: string | null = null;
    getGuestBlobUrl(item.id)
      .then((url) => {
        if (active && url) {
          createdUrl = url;
          setGuestUrl(url);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [mode, item.id, item.filePath]);

  const fileUrl = mode === 'guest' && guestUrl ? guestUrl : `/api/files/${item.id}`;
  const downloadUrl =
    mode === 'guest' && guestUrl ? guestUrl : `/api/files/${item.id}?download=1`;

  const handleCopy = async () => {
    try {
      if (item.kind === 'image') {
        const res = await fetch(fileUrl);
        const blob = await res.blob();
        if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
          let pngBlob = blob;
          if (blob.type !== 'image/png') {
            pngBlob = await new Promise<Blob>((resolve, reject) => {
              const img = new Image();
              const objUrl = URL.createObjectURL(blob);
              img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                  URL.revokeObjectURL(objUrl);
                  reject(new Error('Canvas unavailable'));
                  return;
                }
                ctx.drawImage(img, 0, 0);
                canvas.toBlob((out) => {
                  URL.revokeObjectURL(objUrl);
                  if (out) resolve(out);
                  else reject(new Error('PNG conversion failed'));
                }, 'image/png');
              };
              img.onerror = () => {
                URL.revokeObjectURL(objUrl);
                reject(new Error('Image load failed'));
              };
              img.src = objUrl;
            });
          }
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': pngBlob }),
          ]);
          setCopied(true);
          onToast('Image copied to clipboard');
          setTimeout(() => setCopied(false), 1800);
          return;
        }
      }
      const textToCopy = item.url || item.content || item.title || '';
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      onToast('Copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('Copy not supported in this browser context');
    }
  };

  const startEditing = () => {
    setDraftTitle(item.title ?? '');
    setDraftContent(item.content ?? '');
    setDraftTags(item.tags.join(', '));
    setEditing((v) => !v);
  };
  const handleSaveEdit = async () => {
    const parsedTags = draftTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    await onUpdate(item.id, {
      title: draftTitle.trim() || null,
      content: draftContent,
      tags: parsedTags,
    });
    setEditing(false);
    onToast('Item updated');
  };

  const kindBadge = () => {
    switch (item.kind) {
      case 'code':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            <Code2 className="h-3 w-3 text-indigo-500" />
            {item.language ? `Code · ${item.language}` : 'Code'}
          </span>
        );
      case 'link':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            <Link2 className="h-3 w-3 text-indigo-500" />
            Link
          </span>
        );
      case 'image':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            <ImageIcon className="h-3 w-3 text-indigo-500" />
            Image
          </span>
        );
      case 'pdf':
      case 'file': {
        const audio = isAudioFile(item.mimeType, item.fileName);
        const video = isVideoFile(item.mimeType, item.fileName);
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            <FileText className="h-3 w-3 text-indigo-500" />
            {item.kind === 'pdf' ? 'PDF' : audio ? 'Audio' : video ? 'Video' : 'File'}
          </span>
        );
      }
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            <StickyNote className="h-3 w-3 text-indigo-500" />
            {item.kind === 'markdown' ? 'Markdown' : 'Note'}
          </span>
        );
    }
  };

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {swipeX !== 0 && (
        <div
          className={`pointer-events-none absolute inset-0 flex items-center px-5 text-xs font-semibold text-white ${
            swipeX > 0 ? 'justify-start bg-[var(--tray-accent)]' : 'justify-end bg-amber-600'
          }`}
        >
          {swipeX > 0 ? (item.pinned ? 'Unpin' : 'Pin') : item.archived ? 'Restore' : 'Archive'}
        </div>
      )}
    <article
      onTouchStart={(e) => {
        if (editing || e.touches.length !== 1) return;
        touchStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          locked: null,
        };
      }}
      onTouchMove={(e) => {
        const st = touchStartRef.current;
        if (!st || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - st.x;
        const dy = e.touches[0].clientY - st.y;
        if (!st.locked) {
          if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
          st.locked = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'h' : 'v';
        }
        if (st.locked === 'h') {
          setSwipeX(Math.max(-110, Math.min(110, dx)));
        }
      }}
      onTouchEnd={() => {
        const dx = swipeX;
        touchStartRef.current = null;
        setSwipeX(0);
        if (dx > 75) {
          onUpdate(item.id, { pinned: !item.pinned });
        } else if (dx < -75) {
          onUpdate(item.id, { archived: !item.archived });
        }
      }}
      style={swipeX !== 0 ? { transform: `translateX(${swipeX}px)` } : undefined}
      className={`group relative min-w-0 overflow-hidden rounded-2xl border bg-[var(--tray-surface)] p-4 shadow-2xs transition-transform duration-150 hover:border-[var(--tray-border-hover)] ${
        selected
          ? 'border-[var(--tray-accent)] ring-2 ring-[var(--tray-accent)]/40'
          : item.pinned
          ? 'border-[var(--tray-border)] border-l-2 border-l-[var(--tray-accent)]'
          : 'border-[var(--tray-border)]'
      }`}
    >
      {/* Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {onToggleSelect && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect(item.id, e.shiftKey);
              }}
              aria-label={selected ? 'Deselect item' : 'Select item'}
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] transition ${
                selected
                  ? 'border-[var(--tray-accent)] bg-[var(--tray-accent)] text-[var(--tray-accent-fg)] opacity-100'
                  : selectionActive
                  ? 'border-[var(--tray-border-hover)] bg-[var(--tray-bg)] opacity-100'
                  : 'border-[var(--tray-border-hover)] bg-[var(--tray-bg)] opacity-0 group-hover:opacity-100'
              }`}
            >
              {selected ? <Check className="h-3 w-3" /> : null}
            </button>
          )}
          {kindBadge()}
          {item.pinned && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
              <Pin className="h-3 w-3" />
              Pinned
            </span>
          )}
          {item.shareEnabled && (
            <button
              type="button"
              onClick={() => onOpenShare(item)}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Globe className="h-3 w-3 text-emerald-500" />
              Public
              {item.shareBurnAfterView && <Flame className="h-3 w-3 text-amber-500" />}
            </button>
          )}
          <span className="text-xs text-zinc-400 dark:text-zinc-500">
            {formatRelativeTime(item.createdAt)}
          </span>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1">
          {item.kind !== 'file' && item.kind !== 'pdf' && (
            <button
              type="button"
              onClick={handleCopy}
              title="Copy"
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
          {(item.kind === 'image' || item.kind === 'pdf' || item.kind === 'file') && (
            <a
              href={downloadUrl}
              download
              title="Download"
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => onOpenShare(item)}
            title="Quick Share Link"
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Share</span>
          </button>

          {/* Context-aware Tools Menu (rendered in Portal so it is never clipped) */}
          <button
            ref={buttonRef}
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            title="Tools & actions"
            aria-label="Tools and actions"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen &&
            menuPos &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={menuRef}
                style={{
                  position: 'fixed',
                  top: menuPos.top,
                  bottom: menuPos.bottom,
                  right: menuPos.right,
                }}
                className="z-50 w-52 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-surface)] p-1.5 text-xs shadow-xl"
              >
                {item.kind === 'image' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenImageTools(item, fileUrl);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--tray-accent)]" />
                    Compress / Resize / Edit
                  </button>
                )}

                {item.kind === 'pdf' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenPdfTools(item, fileUrl);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--tray-accent)]" />
                    Edit / Split / Merge PDF
                  </button>
                )}

                {(item.kind === 'file' || item.kind === 'pdf' || item.kind === 'image') && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onZipFile(item, fileUrl);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    <FileArchive className="h-3.5 w-3.5 text-[var(--tray-muted)]" />
                    Compress to .zip
                  </button>
                )}

                {item.kind === 'code' && item.language === 'json' && item.content && (
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false);
                      try {
                        const formatted = JSON.stringify(JSON.parse(item.content!), null, 2);
                        await onUpdate(item.id, { content: formatted });
                        onToast('JSON formatted');
                      } catch {
                        onToast('Invalid JSON');
                      }
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--tray-accent)]" />
                    Format JSON
                  </button>
                )}

                {(item.kind === 'text' || item.kind === 'markdown' || item.kind === 'code') &&
                  item.content && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        const ext =
                          item.kind === 'markdown'
                            ? 'md'
                            : item.language === 'json'
                            ? 'json'
                            : item.language === 'typescript'
                            ? 'ts'
                            : item.language === 'python'
                            ? 'py'
                            : 'txt';
                        const name = `${(item.title || 'tray-note')
                          .toLowerCase()
                          .replace(/[^a-z0-9-_]+/g, '-')
                          .slice(0, 40)}.${ext}`;
                        const blob = new Blob([item.content!], { type: 'text/plain;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = name;
                        a.click();
                        URL.revokeObjectURL(url);
                        onToast(`Exported ${name}`);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--tray-accent)]" />
                      Export as file
                    </button>
                  )}

                {item.kind === 'link' && item.url && (
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false);
                      const clean = stripTrackingParams(item.url!);
                      await navigator.clipboard.writeText(clean);
                      onToast('Clean URL copied');
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--tray-accent)]" />
                    Copy clean URL
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenMetadata(
                      item,
                      item.kind === 'image' || item.kind === 'pdf' || item.kind === 'file'
                        ? fileUrl
                        : null
                    );
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                >
                  <Info className="h-3.5 w-3.5 text-[var(--tray-muted)]" />
                  View metadata
                </button>

                <div className="my-1 border-t border-[var(--tray-border)]" />

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onUpdate(item.id, { pinned: !item.pinned });
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                >
                  <Pin className="h-3.5 w-3.5 text-[var(--tray-muted)]" />
                  {item.pinned ? 'Unpin' : 'Pin to top'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    startEditing();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[var(--tray-muted)]" />
                  Edit
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onUpdate(item.id, { archived: !item.archived });
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                >
                  {item.archived ? (
                    <ArchiveRestore className="h-3.5 w-3.5 text-[var(--tray-muted)]" />
                  ) : (
                    <Archive className="h-3.5 w-3.5 text-[var(--tray-muted)]" />
                  )}
                  {item.archived ? 'Restore' : 'Archive'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete(item.id);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>,
              document.body
            )}
        </div>
      </div>

      {/* Body */}
      {editing ? (
        <div className="space-y-2.5 pt-1">
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Optional title"
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
          />
          {item.content !== null && (
            <textarea
              rows={4}
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
          )}
          <input
            type="text"
            value={draftTags}
            onChange={(e) => setDraftTags(e.target.value)}
            placeholder="Tags (comma-separated)"
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-[var(--tray-muted)]">
              {saveState === 'saving'
                ? 'Saving...'
                : saveState === 'saved'
                ? 'Saved'
                : 'Live auto-save'}
            </span>
            <button
              type="button"
              onClick={handleSaveEdit}
              className="rounded-lg bg-[var(--tray-ink)] px-3 py-1.5 text-xs font-medium text-[var(--tray-bg)] hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {item.kind === 'image' && (
            <button
              type="button"
              onClick={() => onOpenLightbox(fileUrl, item.title, downloadUrl)}
              className="block overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileUrl}
                alt={item.title || 'Uploaded image'}
                className="max-h-72 w-auto object-contain"
              />
            </button>
          )}

          {(item.kind === 'pdf' || item.kind === 'file') && (
            <div className="space-y-2.5">
            <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  {item.kind === 'pdf'
                    ? 'PDF'
                    : isAudioFile(item.mimeType, item.fileName)
                    ? 'AUD'
                    : isVideoFile(item.mimeType, item.fileName)
                    ? 'VID'
                    : 'FILE'}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {item.fileName || item.title}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {formatBytes(item.fileSize)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenLightbox(
                      fileUrl,
                      item.fileName || item.title,
                      downloadUrl,
                      item.kind,
                      item.mimeType
                    )
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </button>
                {item.kind === 'pdf' && (
                  <>
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      New tab
                    </a>
                    <a
                      href={downloadUrl}
                      download={item.fileName || 'document.pdf'}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </>
                )}
              </div>
            </div>
              {isAudioFile(item.mimeType, item.fileName) && (
                <audio controls preload="metadata" src={fileUrl} className="w-full" />
              )}
              {isVideoFile(item.mimeType, item.fileName) && (
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={fileUrl}
                  className="max-h-72 w-full rounded-xl bg-black"
                />
              )}
            </div>
          )}

          {item.kind === 'link' && item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 transition hover:border-indigo-300 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-indigo-800"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                {item.urlMeta?.favicon ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={item.urlMeta.favicon}
                    alt=""
                    className="mt-0.5 h-5 w-5 shrink-0 rounded-sm"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <Globe className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--tray-muted)]">
                    <span className="text-[var(--tray-ink)]">
                      {item.urlMeta?.siteName ||
                        (item.urlMeta?.hostname ? deriveSiteName(item.urlMeta.hostname) : 'Website')}
                    </span>
                    <span>·</span>
                    <span className="truncate font-mono">
                      {item.urlMeta?.hostname || item.url}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {item.urlMeta?.title || item.title || item.urlMeta?.hostname || item.url}
                  </p>
                  {item.urlMeta?.description && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500 dark:text-zinc-400">
                      {item.urlMeta.description}
                    </p>
                  )}
                </div>
              </div>
              {item.urlMeta?.image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={item.urlMeta.image}
                  alt=""
                  className="hidden h-16 w-24 shrink-0 rounded-lg border border-zinc-200 object-cover sm:block dark:border-zinc-800"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <ExternalLink className="h-4 w-4 shrink-0 text-zinc-400" />
              )}
            </a>
          )}

          {item.kind === 'code' && item.content && (
            <pre
              onDoubleClick={startEditing}
              title="Double-click to edit"
              className="overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-950 p-3.5 font-mono text-xs leading-relaxed text-zinc-100 dark:border-zinc-800"
            >
              <code>{item.content}</code>
            </pre>
          )}

          {(item.kind === 'markdown' || item.kind === 'text') && item.content && (
            <div
              onDoubleClick={startEditing}
              title="Double-click to edit"
              className="prose-sm max-w-none text-zinc-800 dark:text-zinc-200"
              dangerouslySetInnerHTML={{
                __html: renderMarkdownToHtml(item.content),
              }}
            />
          )}
        </div>
      )}

      {/* Tags */}
      {item.tags.length > 0 && !editing && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {item.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onTagClick(tag)}
              className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
            >
              #{tag}
            </button>
          ))}
        </div>
      )}
    </article>
    </div>
  );
}
