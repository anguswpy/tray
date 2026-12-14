'use client';

import { Check, Copy, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { PDFDocument } from '@cantoo/pdf-lib';
import { useEffect, useState } from 'react';
import { formatBytes } from '@/lib/detect';
import type { TrayItem } from '@/lib/types';

export function MetadataModal({
  item,
  fileUrl,
  onClose,
}: {
  item: TrayItem | null;
  fileUrl: string | null;
  onClose: () => void;
}) {
  const [sha256, setSha256] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);
  const [pdfInfo, setPdfInfo] = useState<{
    pages: number;
    encrypted: boolean;
    title?: string;
    author?: string;
    creator?: string;
  } | null>(null);

  useEffect(() => {
    if (!item) return;
    setSha256(null);
    setImgDims(null);
    setPdfInfo(null);

    if (fileUrl && (item.kind === 'image' || item.kind === 'pdf' || item.kind === 'file')) {
      fetch(fileUrl)
        .then((r) => r.arrayBuffer())
        .then(async (buf) => {
          if (crypto?.subtle) {
            const hashBuf = await crypto.subtle.digest('SHA-256', buf);
            const hex = Array.from(new Uint8Array(hashBuf))
              .map((b) => b.toString(16).padStart(2, '0'))
              .join('');
            setSha256(hex);
          }
          if (item.kind === 'pdf') {
            try {
              const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
              setPdfInfo({
                pages: doc.getPageCount(),
                encrypted: doc.isEncrypted,
                title: doc.getTitle() || undefined,
                author: doc.getAuthor() || undefined,
                creator: doc.getCreator() || undefined,
              });
            } catch {
              // ignore unparseable PDF
            }
          }
        })
        .catch(() => {});

      if (item.kind === 'image') {
        const img = new Image();
        img.onload = () => setImgDims({ w: img.naturalWidth, h: img.naturalHeight });
        img.src = fileUrl;
      }
    }
  }, [item, fileUrl]);

  const textStats =
    item?.content && (item.kind === 'text' || item.kind === 'markdown' || item.kind === 'code')
      ? {
          chars: item.content.length,
          words: item.content.trim() ? item.content.trim().split(/\s+/).length : 0,
          lines: item.content.split('\n').length,
          bytes: new TextEncoder().encode(item.content).length,
        }
      : null;

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="pb-safe w-full max-w-md rounded-t-3xl border border-[var(--tray-border)] bg-[var(--tray-surface)] p-5 shadow-xl sm:rounded-2xl sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-[var(--tray-accent)]" />
                <h2 className="font-display text-xl leading-none text-[var(--tray-ink)]">
                  Item Metadata
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-[var(--tray-muted)] hover:bg-[var(--tray-surface-2)] hover:text-[var(--tray-ink)]"
                aria-label="Close metadata"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-3">
                <div>
                  <span className="text-[var(--tray-muted)]">Type</span>
                  <p className="mt-0.5 font-mono font-medium uppercase text-[var(--tray-ink)]">
                    {item.kind}
                    {item.language ? ` · ${item.language}` : ''}
                  </p>
                </div>
                {item.fileSize !== null && (
                  <div>
                    <span className="text-[var(--tray-muted)]">File Size</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {formatBytes(item.fileSize)} ({item.fileSize.toLocaleString()} B)
                    </p>
                  </div>
                )}
                {item.mimeType && (
                  <div className="col-span-2">
                    <span className="text-[var(--tray-muted)]">MIME Type</span>
                    <p className="mt-0.5 font-mono text-[var(--tray-ink)]">{item.mimeType}</p>
                  </div>
                )}
                <div>
                  <span className="text-[var(--tray-muted)]">Created</span>
                  <p className="mt-0.5 font-mono text-[var(--tray-ink)]">
                    {new Date(item.createdAt).toLocaleString()}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--tray-muted)]">Updated</span>
                  <p className="mt-0.5 font-mono text-[var(--tray-ink)]">
                    {new Date(item.updatedAt).toLocaleString()}
                  </p>
                </div>
              </div>

              {imgDims && (
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-3">
                  <div>
                    <span className="text-[var(--tray-muted)]">Dimensions</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {imgDims.w} × {imgDims.h}
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--tray-muted)]">Aspect</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {(imgDims.w / imgDims.h).toFixed(2)}:1
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--tray-muted)]">Megapixels</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {((imgDims.w * imgDims.h) / 1_000_000).toFixed(2)} MP
                    </p>
                  </div>
                </div>
              )}

              {pdfInfo && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-3">
                  <div>
                    <span className="text-[var(--tray-muted)]">Pages</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {pdfInfo.pages}
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--tray-muted)]">Encrypted</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {pdfInfo.encrypted ? 'Yes (Locked)' : 'No'}
                    </p>
                  </div>
                  {pdfInfo.title && (
                    <div>
                      <span className="text-[var(--tray-muted)]">PDF Title</span>
                      <p className="mt-0.5 truncate text-[var(--tray-ink)]">{pdfInfo.title}</p>
                    </div>
                  )}
                  {pdfInfo.author && (
                    <div>
                      <span className="text-[var(--tray-muted)]">Author</span>
                      <p className="mt-0.5 truncate text-[var(--tray-ink)]">{pdfInfo.author}</p>
                    </div>
                  )}
                  {pdfInfo.creator && (
                    <div>
                      <span className="text-[var(--tray-muted)]">Creator</span>
                      <p className="mt-0.5 truncate text-[var(--tray-ink)]">{pdfInfo.creator}</p>
                    </div>
                  )}
                </div>
              )}

              {textStats && (
                <div className="grid grid-cols-4 gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-3">
                  <div>
                    <span className="text-[var(--tray-muted)]">Words</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {textStats.words}
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--tray-muted)]">Chars</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {textStats.chars}
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--tray-muted)]">Lines</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {textStats.lines}
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--tray-muted)]">UTF-8</span>
                    <p className="mt-0.5 font-mono font-medium text-[var(--tray-ink)]">
                      {formatBytes(textStats.bytes)}
                    </p>
                  </div>
                </div>
              )}

              {sha256 && (
                <div className="rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--tray-muted)]">SHA-256 Checksum</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(sha256);
                        setCopiedHash(true);
                        setTimeout(() => setCopiedHash(false), 1500);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--tray-accent)] hover:underline"
                    >
                      {copiedHash ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedHash ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px] text-[var(--tray-ink)]">
                    {sha256}
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
