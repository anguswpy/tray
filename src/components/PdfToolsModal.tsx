'use client';

import { PDFDocument, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  GripVertical,
  Lock,
  Plus,
  RotateCw,
  Save,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { formatBytes } from '@/lib/detect';
import type { TrayItem } from '@/lib/types';

interface PageEntry {
  id: string;
  sourceIndex: number;
  rotate: number;
  included: boolean;
  thumbUrl: string | null;
}

export function PdfToolsModal({
  item,
  fileUrl,
  otherPdfs = [],
  onClose,
  onSaveNew,
  onToast,
}: {
  item: TrayItem | null;
  fileUrl: string | null;
  otherPdfs?: { item: TrayItem; getBytes: () => Promise<Uint8Array | null> }[];
  onClose: () => void;
  onSaveNew: (file: File) => Promise<void>;
  onToast: (text: string) => void;
}) {
  const [sourceBytes, setSourceBytes] = useState<ArrayBuffer | null>(null);
  const [pages, setPages] = useState<PageEntry[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);
  const [addPageNumbers, setAddPageNumbers] = useState(false);
  const [compressStreams, setCompressStreams] = useState(true);
  const [watermark, setWatermark] = useState('');
  const [lockPassword, setLockPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [wasLocked, setWasLocked] = useState(false);
  const [saveUnlocked, setSaveUnlocked] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadPdfWithOptionalPassword = useCallback(
    async (buf: ArrayBuffer, password?: string) => {
      setLoading(true);
      try {
        const doc = await PDFDocument.load(buf, {
          ...(password !== undefined ? { password } : {}),
        });
        const count = doc.getPageCount();
        setWasLocked(Boolean(password !== undefined || doc.isEncrypted));
        setNeedsPassword(false);

        // Render page thumbnails using pdfjs-dist
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(buf.slice(0)),
          ...(password !== undefined ? { password } : {}),
        });
        const pdf = await loadingTask.promise;

        const entries: PageEntry[] = [];
        for (let i = 1; i <= count; i++) {
          let thumbUrl: string | null = null;
          try {
            const page = await pdf.getPage(i);
            const viewport = page.getViewport({ scale: 0.75 });
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              await page.render({ canvasContext: ctx, viewport, canvas }).promise;
              thumbUrl = canvas.toDataURL('image/jpeg', 0.82);
            }
          } catch {
            // fallback without thumbnail
          }
          entries.push({
            id: `p-${i - 1}`,
            sourceIndex: i - 1,
            rotate: 0,
            included: true,
            thumbUrl,
          });
        }
        setPages(entries);
        setSelectedIdx(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/encrypt|password/i.test(msg)) {
          setNeedsPassword(true);
          if (password !== undefined) {
            onToast('Incorrect PDF password');
          }
        } else {
          onToast('Could not read PDF');
        }
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (!item || !fileUrl) return;
    let cancelled = false;
    setPages([]);
    setMergeFiles([]);
    setLockPassword('');
    setUnlockPassword('');
    setNeedsPassword(false);
    setWasLocked(false);
    setLoading(true);

    fetch(fileUrl)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        if (cancelled) return;
        setSourceBytes(buf);
        return loadPdfWithOptionalPassword(buf);
      })
      .catch(() => {
        if (!cancelled) {
          onToast('Could not load PDF');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item, fileUrl, loadPdfWithOptionalPassword, onToast]);

  const handleDropPage = (targetIdx: number, e?: React.DragEvent) => {
    const rawFrom = e?.dataTransfer?.getData('text/plain');
    const fromIdx =
      dragIdx !== null ? dragIdx : rawFrom !== undefined && rawFrom !== '' ? Number(rawFrom) : null;
    if (fromIdx === null || Number.isNaN(fromIdx) || fromIdx === targetIdx) {
      setDragIdx(null);
      setOverIdx(null);
      return;
    }
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setSelectedIdx(targetIdx);
    setDragIdx(null);
    setOverIdx(null);
  };

  const buildPdf = async (): Promise<File | null> => {
    if (!sourceBytes || !item) return null;
    const srcDoc = await PDFDocument.load(sourceBytes, {
      ...(unlockPassword ? { password: unlockPassword } : {}),
    });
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
          outDoc.getPage(idx).drawText(`${idx + 1} / ${total}`, {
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

    const finalPassword = lockPassword.trim()
      ? lockPassword.trim()
      : wasLocked && !saveUnlocked && unlockPassword
      ? unlockPassword
      : null;

    if (finalPassword) {
      outDoc.encrypt({
        userPassword: finalPassword,
        ownerPassword: finalPassword,
        permissions: {
          printing: 'highResolution',
          modifying: false,
          copying: false,
          annotating: true,
        },
      });
    }

    const bytes = await outDoc.save({
      useObjectStreams: finalPassword ? false : compressStreams,
    });
    const baseName = (item.fileName || 'document').replace(/\.pdf$/i, '');
    const suffix = finalPassword ? '-locked' : wasLocked && saveUnlocked ? '-unlocked' : '-edited';
    return new File([new Uint8Array(bytes)], `${baseName}${suffix}.pdf`, {
      type: 'application/pdf',
    });
  };

  const selectedPage = pages[selectedIdx];

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-0 backdrop-blur-xs sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="flex h-full w-full flex-col overflow-hidden bg-[var(--tray-surface)] shadow-2xl sm:h-[92vh] sm:max-w-6xl sm:rounded-2xl sm:border sm:border-[var(--tray-border)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Studio Bar */}
            <div className="flex items-center justify-between border-b border-[var(--tray-border)] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-[var(--tray-accent)]" />
                <h2 className="font-display text-xl leading-none text-[var(--tray-ink)]">
                  PDF Studio
                </h2>
                <span className="hidden truncate font-mono text-xs text-[var(--tray-muted)] sm:inline">
                  {item.fileName} · {formatBytes(item.fileSize)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {!needsPassword && !loading && (
                  <>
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
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-1.5 text-xs font-medium text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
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
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--tray-accent)] px-4 py-1.5 text-xs font-medium text-[var(--tray-accent-fg)] hover:bg-[var(--tray-accent-hover)] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {busy ? 'Processing...' : 'Save to Tray'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-1.5 text-[var(--tray-muted)] hover:bg-[var(--tray-surface-2)] hover:text-[var(--tray-ink)]"
                  aria-label="Close PDF Studio"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {needsPassword ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (sourceBytes) {
                      loadPdfWithOptionalPassword(sourceBytes, unlockPassword);
                    }
                  }}
                  className="w-full max-w-sm space-y-3 rounded-2xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-5 text-center"
                >
                  <Lock className="mx-auto h-7 w-7 text-[var(--tray-accent)]" />
                  <h3 className="text-sm font-semibold text-[var(--tray-ink)]">
                    This PDF is password-protected
                  </h3>
                  <p className="text-xs text-[var(--tray-muted)]">
                    Enter the password to preview, edit, or save an unlocked copy.
                  </p>
                  <input
                    type="password"
                    value={unlockPassword}
                    onChange={(e) => setUnlockPassword(e.target.value)}
                    placeholder="Enter PDF password"
                    className="w-full rounded-xl border border-[var(--tray-border)] bg-[var(--tray-surface)] px-3 py-2 text-xs text-[var(--tray-ink)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--tray-accent)] px-4 py-2 text-xs font-medium text-[var(--tray-accent-fg)]"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    Unlock PDF
                  </button>
                </form>
              </div>
            ) : loading ? (
              <div className="flex flex-1 items-center justify-center text-xs text-[var(--tray-muted)]">
                Rendering PDF pages...
              </div>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
                {/* Left: Draggable Thumbnail Grid */}
                <div className="flex-1 overflow-y-auto bg-[var(--tray-bg)] p-4">
                  <div className="mb-3 flex items-center justify-between text-xs text-[var(--tray-muted)]">
                    <span>
                      Drag pages to reorder · {pages.filter((p) => p.included).length} of{' '}
                      {pages.length} selected
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {pages.map((p, idx) => {
                      const isDropTarget =
                        overIdx === idx && dragIdx !== null && dragIdx !== idx;
                      const isDragging = dragIdx === idx;
                      return (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e) => {
                          setDragIdx(idx);
                          e.dataTransfer.setData('text/plain', String(idx));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'move';
                          if (overIdx !== idx) setOverIdx(idx);
                        }}
                        onDragLeave={() => {
                          if (overIdx === idx) setOverIdx(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleDropPage(idx, e);
                        }}
                        onDragEnd={() => {
                          setDragIdx(null);
                          setOverIdx(null);
                        }}
                        onClick={() => setSelectedIdx(idx)}
                        className={`group relative cursor-grab rounded-xl border p-2 transition active:cursor-grabbing ${
                          isDropTarget
                            ? 'border-[var(--tray-accent)] bg-[var(--tray-accent)]/10 ring-2 ring-[var(--tray-accent)] scale-[1.02]'
                            : selectedIdx === idx
                            ? 'border-[var(--tray-accent)] bg-[var(--tray-surface)] shadow-sm'
                            : 'border-[var(--tray-border)] bg-[var(--tray-surface)] hover:border-[var(--tray-border-hover)]'
                        } ${isDragging ? 'opacity-40 scale-95' : !p.included ? 'opacity-45' : ''}`}
                      >
                        {isDropTarget && (
                          <div className="pointer-events-none absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--tray-accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--tray-accent-fg)] shadow">
                            Move to #{idx + 1}
                          </div>
                        )}
                        <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--tray-muted)]">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <GripVertical className="h-3 w-3" />
                            #{idx + 1}
                          </span>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (idx === 0) return;
                                setPages((prev) => {
                                  const next = [...prev];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  return next;
                                });
                                setSelectedIdx(idx - 1);
                              }}
                              title="Move earlier"
                              className="rounded p-1 hover:bg-[var(--tray-surface-2)] disabled:opacity-30"
                            >
                              <ChevronLeft className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === pages.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (idx === pages.length - 1) return;
                                setPages((prev) => {
                                  const next = [...prev];
                                  [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                  return next;
                                });
                                setSelectedIdx(idx + 1);
                              }}
                              title="Move later"
                              className="rounded p-1 hover:bg-[var(--tray-surface-2)] disabled:opacity-30"
                            >
                              <ChevronRight className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPages((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, rotate: (x.rotate + 90) % 360 } : x
                                  )
                                );
                              }}
                              title="Rotate 90°"
                              className="rounded p-1 hover:bg-[var(--tray-surface-2)]"
                            >
                              <RotateCw className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPages((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, included: !x.included } : x
                                  )
                                );
                              }}
                              title={p.included ? 'Remove page' : 'Restore page'}
                              className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-lg border border-[var(--tray-border)] bg-white">
                          {p.thumbUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={p.thumbUrl}
                              alt={`Page ${p.sourceIndex + 1}`}
                              draggable={false}
                              style={{ transform: `rotate(${p.rotate}deg)` }}
                              className="max-h-full max-w-full select-none object-contain transition-transform"
                            />
                          ) : (
                            <span className="font-mono text-xs text-zinc-400">
                              Page {p.sourceIndex + 1}
                            </span>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Live Preview + Controls */}
                <div className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-[var(--tray-border)] bg-[var(--tray-surface)] p-4 lg:w-80 lg:border-t-0 lg:border-l">
                  {selectedPage?.thumbUrl && (
                    <div className="hidden lg:block">
                      <p className="mb-1.5 text-xs font-medium text-[var(--tray-muted)]">
                        Page {selectedPage.sourceIndex + 1} Preview
                      </p>
                      <div className="flex h-52 items-center justify-center overflow-hidden rounded-xl border border-[var(--tray-border)] bg-white p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={selectedPage.thumbUrl}
                          alt="Selected page preview"
                          style={{ transform: `rotate(${selectedPage.rotate}deg)` }}
                          className="max-h-full max-w-full object-contain transition-transform"
                        />
                      </div>
                    </div>
                  )}

                  {/* Merge PDF */}
                  <div className="space-y-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--tray-muted)]">
                        {mergeFiles.length > 0
                          ? `+${mergeFiles.length} PDF(s) to merge`
                          : 'Merge another PDF'}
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
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {otherPdfs.length > 0 && (
                      <select
                        aria-label="Merge PDF from Tray"
                        defaultValue=""
                        onChange={async (e) => {
                          const id = e.target.value;
                          e.target.value = '';
                          const found = otherPdfs.find((p) => p.item.id === id);
                          if (!found) return;
                          const bytes = await found.getBytes();
                          if (bytes) {
                            const file = new File(
                              [new Uint8Array(bytes)],
                              found.item.fileName || 'tray.pdf',
                              { type: 'application/pdf' }
                            );
                            setMergeFiles((prev) => [...prev, file]);
                            onToast(`Added ${file.name} to merge`);
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--tray-border)] bg-[var(--tray-surface)] px-2.5 py-1.5 text-xs text-[var(--tray-ink)] focus:outline-none"
                      >
                        <option value="" disabled>
                          + Merge PDF from Tray...
                        </option>
                        {otherPdfs.map((p) => (
                          <option key={p.item.id} value={p.item.id}>
                            {p.item.fileName || p.item.title || 'Untitled PDF'}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Lock / Unlock */}
                  {wasLocked && (
                    <label className="flex items-center gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs text-[var(--tray-ink)]">
                      <input
                        type="checkbox"
                        checked={saveUnlocked}
                        onChange={(e) => setSaveUnlocked(e.target.checked)}
                        className="accent-[var(--tray-accent)]"
                      />
                      Save unlocked (remove password)
                    </label>
                  )}

                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[var(--tray-muted)]">
                      <Lock className="h-3.5 w-3.5" />
                      Lock with password (AES-256)
                    </label>
                    <input
                      type="password"
                      value={lockPassword}
                      onChange={(e) => setLockPassword(e.target.value)}
                      placeholder="Optional password to lock PDF"
                      className="w-full rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs text-[var(--tray-ink)] placeholder:text-[var(--tray-muted)] focus:outline-none"
                    />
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
                      Optimize
                    </label>
                    <label className="flex items-center gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-[var(--tray-ink)]">
                      <input
                        type="checkbox"
                        checked={addPageNumbers}
                        onChange={(e) => setAddPageNumbers(e.target.checked)}
                        className="accent-[var(--tray-accent)]"
                      />
                      Page #
                    </label>
                  </div>

                  <input
                    type="text"
                    value={watermark}
                    onChange={(e) => setWatermark(e.target.value)}
                    placeholder="Optional watermark text"
                    className="w-full rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs text-[var(--tray-ink)] placeholder:text-[var(--tray-muted)] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
