'use client';

import {
  ArrowDown,
  ArrowUp,
  Download,
  FileText,
  Plus,
  RotateCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { useEffect, useState } from 'react';
import { formatBytes } from '@/lib/detect';
import type { TrayItem } from '@/lib/types';

interface PageEntry {
  sourceIndex: number;
  rotate: number;
  included: boolean;
}

export function PdfToolsModal({
  item,
  fileUrl,
  onClose,
  onSaveNew,
  onToast,
}: {
  item: TrayItem | null;
  fileUrl: string | null;
  onClose: () => void;
  onSaveNew: (file: File) => Promise<void>;
  onToast: (text: string) => void;
}) {
  const [sourceBytes, setSourceBytes] = useState<ArrayBuffer | null>(null);
  const [pages, setPages] = useState<PageEntry[]>([]);
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);
  const [addPageNumbers, setAddPageNumbers] = useState(false);
  const [compressStreams, setCompressStreams] = useState(true);
  const [watermark, setWatermark] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!item || !fileUrl) return;
    let cancelled = false;
    setLoading(true);
    setPages([]);
    setMergeFiles([]);
    fetch(fileUrl)
      .then((r) => r.arrayBuffer())
      .then(async (buf) => {
        if (cancelled) return;
        setSourceBytes(buf);
        const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
        const count = doc.getPageCount();
        setPages(
          Array.from({ length: count }, (_, idx) => ({
            sourceIndex: idx,
            rotate: 0,
            included: true,
          }))
        );
      })
      .catch(() => onToast('Could not read PDF'))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item, fileUrl, onToast]);

  const buildPdf = async (): Promise<File | null> => {
    if (!sourceBytes || !item) return null;
    const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
    const outDoc = await PDFDocument.create();

    const activePages = pages.filter((p) => p.included);
    if (activePages.length === 0 && mergeFiles.length === 0) {
      onToast('Select at least one page');
      return null;
    }

    if (activePages.length > 0) {
      const copied = await outDoc.copyPages(
        srcDoc,
        activePages.map((p) => p.sourceIndex)
      );
      copied.forEach((page, i) => {
        const rot = activePages[i].rotate;
        if (rot !== 0) {
          page.setRotation(degrees((page.getRotation().angle + rot) % 360));
        }
        outDoc.addPage(page);
      });
    }

    for (const mf of mergeFiles) {
      const mBuf = await mf.arrayBuffer();
      const mDoc = await PDFDocument.load(mBuf, { ignoreEncryption: true });
      const copied = await outDoc.copyPages(mDoc, mDoc.getPageIndices());
      copied.forEach((p) => outDoc.addPage(p));
    }

    if (addPageNumbers || watermark.trim()) {
      const font = await outDoc.embedFont(StandardFonts.Helvetica);
      const total = outDoc.getPageCount();
      outDoc.getPages().forEach((page, idx) => {
        const { width, height } = page.getSize();
        if (addPageNumbers) {
          const label = `${idx + 1} / ${total}`;
          page.drawText(label, {
            x: width / 2 - 14,
            y: 18,
            size: 10,
            font,
            color: rgb(0.45, 0.45, 0.45),
          });
        }
        if (watermark.trim()) {
          page.drawText(watermark.trim(), {
            x: width * 0.2,
            y: height * 0.5,
            size: 32,
            font,
            color: rgb(0.6, 0.6, 0.6),
            opacity: 0.22,
            rotate: degrees(30),
          });
        }
      });
    }

    const bytes = await outDoc.save({ useObjectStreams: compressStreams });
    const baseName = (item.fileName || 'document').replace(/\.pdf$/i, '');
    return new File([new Uint8Array(bytes)], `${baseName}-edited.pdf`, {
      type: 'application/pdf',
    });
  };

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
            className="pb-safe w-full max-w-lg rounded-t-3xl border border-[var(--tray-border)] bg-[var(--tray-surface)] p-5 shadow-xl sm:rounded-2xl sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--tray-accent)]" />
                <h2 className="font-display text-xl leading-none text-[var(--tray-ink)]">
                  PDF Tools
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-[var(--tray-muted)] hover:bg-[var(--tray-surface-2)] hover:text-[var(--tray-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loading ? (
              <p className="py-8 text-center text-xs text-[var(--tray-muted)]">Loading PDF pages...</p>
            ) : (
              <div className="space-y-4">
                {/* Pages list */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--tray-muted)]">
                      Pages ({pages.filter((p) => p.included).length} of {pages.length} selected)
                    </span>
                    <span className="font-mono text-[11px] text-[var(--tray-muted)]">
                      Original: {formatBytes(item.fileSize)}
                    </span>
                  </div>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-2">
                    {pages.map((p, idx) => (
                      <div
                        key={p.sourceIndex}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                          p.included
                            ? 'border-[var(--tray-border)] bg-[var(--tray-surface)] text-[var(--tray-ink)]'
                            : 'border-transparent bg-transparent text-[var(--tray-muted)] opacity-50'
                        }`}
                      >
                        <span className="font-mono">
                          Page {p.sourceIndex + 1}
                          {p.rotate !== 0 ? ` (${p.rotate}°)` : ''}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setPages((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, rotate: (x.rotate + 90) % 360 } : x
                                )
                              )
                            }
                            title="Rotate 90°"
                            className="rounded p-1 hover:bg-[var(--tray-surface-2)]"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setPages((prev) => {
                                const copy = [...prev];
                                [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                return copy;
                              })
                            }
                            title="Move up"
                            className="rounded p-1 hover:bg-[var(--tray-surface-2)] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === pages.length - 1}
                            onClick={() =>
                              setPages((prev) => {
                                const copy = [...prev];
                                [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                return copy;
                              })
                            }
                            title="Move down"
                            className="rounded p-1 hover:bg-[var(--tray-surface-2)] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPages((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, included: !x.included } : x
                                )
                              )
                            }
                            title={p.included ? 'Remove page' : 'Restore page'}
                            className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Merge PDF */}
                <div className="flex items-center justify-between rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs">
                  <span className="text-[var(--tray-muted)]">
                    {mergeFiles.length > 0
                      ? `Merging +${mergeFiles.length} PDF(s)`
                      : 'Append / Merge another PDF'}
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--tray-border)] bg-[var(--tray-surface)] px-2.5 py-1 font-medium text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]">
                    <Plus className="h-3.5 w-3.5" />
                    Add PDF
                    <input
                      type="file"
                      accept="application/pdf"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) setMergeFiles((prev) => [...prev, ...files]);
                      }}
                    />
                  </label>
                </div>

                {/* Options */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-[var(--tray-ink)]">
                    <input
                      type="checkbox"
                      checked={compressStreams}
                      onChange={(e) => setCompressStreams(e.target.checked)}
                      className="accent-[var(--tray-accent)]"
                    />
                    Optimize / Compress
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-[var(--tray-ink)]">
                    <input
                      type="checkbox"
                      checked={addPageNumbers}
                      onChange={(e) => setAddPageNumbers(e.target.checked)}
                      className="accent-[var(--tray-accent)]"
                    />
                    Add page numbers
                  </label>
                </div>

                <input
                  type="text"
                  value={watermark}
                  onChange={(e) => setWatermark(e.target.value)}
                  placeholder="Optional watermark text (e.g. CONFIDENTIAL)"
                  className="w-full rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs text-[var(--tray-ink)] placeholder:text-[var(--tray-muted)] focus:outline-none"
                />

                <div className="flex items-center justify-end gap-2 border-t border-[var(--tray-border)] pt-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const file = await buildPdf();
                        if (!file) return;
                        const url = URL.createObjectURL(file);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = file.name;
                        a.click();
                        URL.revokeObjectURL(url);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs font-medium text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const file = await buildPdf();
                        if (!file) return;
                        await onSaveNew(file);
                        onToast(`Saved ${file.name}`);
                        onClose();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--tray-accent)] px-4 py-2 text-xs font-medium text-[var(--tray-accent-fg)] hover:bg-[var(--tray-accent-hover)] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {busy ? 'Processing...' : 'Save to Tray'}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
