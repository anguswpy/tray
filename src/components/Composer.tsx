'use client';

import { ClipboardPaste, Paperclip, Pin, Radio, Send, Share2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { detectTextKind } from '@/lib/detect';
import { extractTableMarkdownFromClipboard } from '@/lib/table-paste';

export function Composer({
  inputRef,
  defaultPinOnDrop = false,
  onCreateText,
  onUploadFiles,
  onQuickShareText,
  onQuickShareFile,
  onSendNearbyText,
  onToast,
}: {
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  defaultPinOnDrop?: boolean;
  onCreateText: (
    content: string,
    tags: string[],
    options?: { pinned?: boolean; openShare?: boolean }
  ) => Promise<void>;
  onUploadFiles: (files: File[], tags: string[]) => Promise<void>;
  onQuickShareText?: (content: string, tags: string[]) => Promise<void>;
  onQuickShareFile?: (file: File, tags: string[]) => Promise<void>;
  onSendNearbyText?: (text: string) => void;
  onToast: (text: string) => void;
}) {
  const [content, setContent] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [pinOnDrop, setPinOnDrop] = useState(defaultPinOnDrop);

  useEffect(() => {
    setPinOnDrop(defaultPinOnDrop);
  }, [defaultPinOnDrop]);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const quickShareFileRef = useRef<HTMLInputElement>(null);
  const localTextareaRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = inputRef ?? localTextareaRef;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 68), 360);
    el.style.height = `${nextHeight}px`;
  }, [content, textareaRef]);

  const detected = useMemo(() => {
    if (!content.trim()) return null;
    return detectTextKind(content);
  }, [content]);

  const addTag = (raw: string) => {
    const clean = raw.trim().replace(/^#/, '').toLowerCase();
    if (clean && !tags.includes(clean)) {
      setTags((prev) => [...prev, clean]);
    }
    setTagInput('');
  };

  const collectPendingTags = () => {
    const clean = tagInput.trim().replace(/^#/, '').toLowerCase();
    if (clean && !tags.includes(clean)) {
      return [...tags, clean];
    }
    return tags;
  };

  const handleSubmit = async (opts?: { openShare?: boolean }) => {
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    try {
      const finalTags = collectPendingTags();
      await onCreateText(content, finalTags, {
        pinned: pinOnDrop,
        openShare: opts?.openShare,
      });
      setContent('');
      setTags([]);
      setTagInput('');
      setPinOnDrop(defaultPinOnDrop);
    } finally {
      setSubmitting(false);
    }
  };

  const handleClipboardButton = async () => {
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const ext = imageType.split('/')[1] || 'png';
            const file = new File([blob], `clipboard-${Date.now()}.${ext}`, {
              type: imageType,
            });
            await onUploadFiles([file], tags);
            return;
          }
        }
      }
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        await onCreateText(text, tags);
      } else {
        onToast('Clipboard is empty');
      }
    } catch {
      onToast('Press Cmd/Ctrl+V anywhere to paste');
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--tray-border)] bg-[var(--tray-surface)] p-4 shadow-xs transition focus-within:border-[var(--tray-accent)]">
      <textarea
        ref={textareaRef}
        rows={2}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onPaste={(e) => {
          if (!e.clipboardData) return;
          const tableMd = extractTableMarkdownFromClipboard(e.clipboardData);
          if (tableMd) {
            e.preventDefault();
            const el = e.currentTarget;
            const start = el.selectionStart ?? content.length;
            const end = el.selectionEnd ?? content.length;
            const next = content.slice(0, start) + tableMd + content.slice(end);
            setContent(next);
          }
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            handleSubmit();
          }
        }}
        placeholder="Drop anything, paste a screenshot (⌘V), or type a note..."
        className="min-h-[68px] max-h-[360px] w-full resize-none overflow-y-auto bg-transparent text-base leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none sm:text-sm dark:text-zinc-100 dark:placeholder:text-zinc-500"
      />

      {/* Tag chips + input */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
          >
            #{tag}
            <button
              type="button"
              onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
              className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addTag(tagInput);
            }
          }}
          placeholder="+ add tag"
          className="w-28 bg-transparent text-base text-zinc-600 placeholder:text-zinc-400 focus:outline-none sm:w-24 sm:text-xs dark:text-zinc-300 dark:placeholder:text-zinc-500"
        />
      </div>

      {/* Bottom Toolbar */}
      <div className="mt-3 flex flex-col gap-2.5 border-t border-zinc-100 pt-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800/80">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length > 0) {
                const finalTags = collectPendingTags();
                onUploadFiles(files, finalTags);
                setTags([]);
                setTagInput('');
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <Paperclip className="h-3.5 w-3.5" />
            Upload file
          </button>
          <button
            type="button"
            onClick={handleClipboardButton}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Paste
          </button>
          {detected && (
            <span className="ml-1 rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-600 transition-opacity dark:bg-indigo-500/20 dark:text-indigo-300">
              {detected.kind === 'code' && detected.language
                ? `Code · ${detected.language}`
                : detected.kind === 'link' && detected.urlMeta?.hostname
                ? `Link · ${detected.urlMeta.hostname}`
                : detected.kind.charAt(0).toUpperCase() + detected.kind.slice(1)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPinOnDrop((v) => !v)}
            title={pinOnDrop ? 'Pinned on drop' : 'Pin on drop'}
            aria-label="Pin on drop"
            aria-pressed={pinOnDrop}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-xs transition active:scale-95 sm:h-8 sm:w-8 ${
              pinOnDrop
                ? 'border-[var(--tray-accent)] bg-[var(--tray-accent)]/15 text-[var(--tray-accent)]'
                : 'border-[var(--tray-border)] bg-[var(--tray-bg)] text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
          </button>

          <input
            ref={quickShareFileRef}
            type="file"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file && onQuickShareFile) {
                setSubmitting(true);
                try {
                  const finalTags = collectPendingTags();
                  await onQuickShareFile(file, finalTags);
                  setTags([]);
                  setTagInput('');
                } finally {
                  setSubmitting(false);
                }
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={async () => {
              if (submitting) return;
              if (!content.trim()) {
                if (onQuickShareFile) {
                  quickShareFileRef.current?.click();
                }
                return;
              }
              if (onQuickShareText) {
                setSubmitting(true);
                try {
                  const finalTags = collectPendingTags();
                  await onQuickShareText(content.trim(), finalTags);
                  setContent('');
                  setTags([]);
                  setTagInput('');
                  setPinOnDrop(defaultPinOnDrop);
                } finally {
                  setSubmitting(false);
                }
              } else {
                await handleSubmit({ openShare: true });
              }
            }}
            disabled={submitting || (!content.trim() && !onQuickShareFile)}
            title="Quick share without adding to Tray (text or pick a file)"
            aria-label="Quick share without adding to Tray"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] text-[var(--tray-muted)] transition active:scale-95 hover:text-[var(--tray-ink)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:w-8"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>

          {onSendNearbyText && (
            <button
              type="button"
              onClick={() => onSendNearbyText(content.trim())}
              disabled={!content.trim() || submitting}
              title="Send via Nearby Drop"
              aria-label="Send via Nearby Drop"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] text-[var(--tray-muted)] transition active:scale-95 hover:text-[var(--tray-ink)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:w-8"
            >
              <Radio className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={!content.trim() || submitting}
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--tray-accent)] px-4 py-1.5 text-xs font-medium text-[var(--tray-accent-fg)] shadow-xs transition active:scale-[0.97] hover:bg-[var(--tray-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:flex-none"
          >
            <Send className="h-3.5 w-3.5" />
            Drop to Tray
          </button>
        </div>
      </div>
    </div>
  );
}
