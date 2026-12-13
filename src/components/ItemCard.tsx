'use client';

import {
  Archive,
  ArchiveRestore,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Globe,
  Image as ImageIcon,
  Link2,
  Pencil,
  Pin,
  Share2,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes, formatRelativeTime } from '@/lib/detect';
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
  onTagClick,
  onToast,
}: {
  item: TrayItem;
  mode?: 'local' | 'supabase' | 'guest';
  onUpdate: (id: string, patch: Partial<TrayItem>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenShare: (item: TrayItem) => void;
  onOpenLightbox: (src: string, title: string | null, downloadHref: string) => void;
  onTagClick: (tag: string) => void;
  onToast: (text: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.title ?? '');
  const [draftContent, setDraftContent] = useState(item.content ?? '');
  const [draftTags, setDraftTags] = useState(item.tags.join(', '));
  const [guestUrl, setGuestUrl] = useState<string | null>(null);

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
      case 'file':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            <FileText className="h-3 w-3 text-indigo-500" />
            {item.kind === 'pdf' ? 'PDF' : 'File'}
          </span>
        );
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
    <article
      className={`animate-tray-card group min-w-0 overflow-hidden rounded-2xl border bg-[#FFFDF9] p-4 shadow-2xs transition-all duration-150 hover:border-[#D6CFC2] dark:bg-[#191817] dark:hover:border-[#3A3633] ${
        item.pinned
          ? 'border-[#E6E1D6] border-l-2 border-l-[#D9532F] dark:border-[#2B2826] dark:border-l-[#F06449]'
          : 'border-[#E6E1D6] dark:border-[#2B2826]'
      }`}
    >
      {/* Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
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
          <button
            type="button"
            onClick={() => onUpdate(item.id, { pinned: !item.pinned })}
            title={item.pinned ? 'Unpin' : 'Pin to top'}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition ${
              item.pinned
                ? 'text-amber-500 hover:bg-amber-500/10'
                : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={startEditing}
            title="Edit"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onUpdate(item.id, { archived: !item.archived })}
            title={item.archived ? 'Restore' : 'Archive'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {item.archived ? (
              <ArchiveRestore className="h-3.5 w-3.5" />
            ) : (
              <Archive className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            title="Delete"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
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
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveEdit}
              className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
            >
              Save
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
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  {item.kind === 'pdf' ? 'PDF' : 'FILE'}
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
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Open
                <ExternalLink className="h-3 w-3" />
              </a>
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
                  <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {item.urlMeta?.title || item.title || item.urlMeta?.hostname || item.url}
                  </p>
                  {item.urlMeta?.description && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500 dark:text-zinc-400">
                      {item.urlMeta.description}
                    </p>
                  )}
                  <p className="mt-1 truncate text-[11px] text-zinc-400 dark:text-zinc-500">
                    {item.urlMeta?.hostname || item.url}
                  </p>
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
            <pre className="overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-950 p-3.5 font-mono text-xs leading-relaxed text-zinc-100 dark:border-zinc-800">
              <code>{item.content}</code>
            </pre>
          )}

          {(item.kind === 'markdown' || item.kind === 'text') && item.content && (
            <div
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
  );
}
