'use client';

import {
  Crop,
  Download,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Pencil,
  RotateCw,
  Save,
  ShieldCheck,
  Undo2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { formatBytes } from '@/lib/detect';
import type { TrayItem } from '@/lib/types';

type OutputFormat = 'image/webp' | 'image/jpeg' | 'image/png';
type ResizePreset = '100' | '75' | '50' | '1200' | '800';
type CropPreset = 'original' | '1:1' | '16:9' | '4:3';

interface Stroke {
  color: string;
  highlighter: boolean;
  points: { x: number; y: number }[];
}

const PEN_COLORS = ['#D9532F', '#2563EB', '#16A34A', '#FACC15', '#111827'];

export function ImageToolsModal({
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
  const [format, setFormat] = useState<OutputFormat>('image/webp');
  const [quality, setQuality] = useState(82);
  const [resize, setResize] = useState<ResizePreset>('100');
  const [crop, setCrop] = useState<CropPreset>('original');
  const [rotate, setRotate] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [annotateMode, setAnnotateMode] = useState(false);
  const [penColor, setPenColor] = useState(PEN_COLORS[0]);
  const [highlighter, setHighlighter] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const drawingRef = useRef(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item || !fileUrl) return;
    let cancelled = false;
    let objUrl: string | null = null;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;

      if (crop !== 'original') {
        const targetRatio = crop === '1:1' ? 1 : crop === '16:9' ? 16 / 9 : 4 / 3;
        const srcRatio = sw / sh;
        if (srcRatio > targetRatio) {
          const newW = Math.round(sh * targetRatio);
          sx = Math.round((sw - newW) / 2);
          sw = newW;
        } else {
          const newH = Math.round(sw / targetRatio);
          sy = Math.round((sh - newH) / 2);
          sh = newH;
        }
      }

      let w = sw;
      let h = sh;

      if (resize === '75') {
        w = Math.round(w * 0.75);
        h = Math.round(h * 0.75);
      } else if (resize === '50') {
        w = Math.round(w * 0.5);
        h = Math.round(h * 0.5);
      } else if (resize === '1200' && Math.max(w, h) > 1200) {
        const s = 1200 / Math.max(w, h);
        w = Math.round(w * s);
        h = Math.round(h * s);
      } else if (resize === '800' && Math.max(w, h) > 800) {
        const s = 800 / Math.max(w, h);
        w = Math.round(w * s);
        h = Math.round(h * s);
      }

      const rotated90 = rotate % 180 !== 0;
      const canvas = document.createElement('canvas');
      canvas.width = rotated90 ? h : w;
      canvas.height = rotated90 ? w : h;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotate * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.drawImage(img, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
      ctx.restore();

      for (const stroke of strokes) {
        if (stroke.points.length < 2) continue;
        ctx.save();
        ctx.strokeStyle = stroke.color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = stroke.highlighter ? 0.35 : 0.95;
        ctx.lineWidth = Math.max(
          stroke.highlighter ? 14 : 4,
          Math.round(Math.max(canvas.width, canvas.height) * (stroke.highlighter ? 0.025 : 0.006))
        );
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x * canvas.width, stroke.points[0].y * canvas.height);
        for (let i = 1; i < stroke.points.length; i++) {
          ctx.lineTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
        }
        ctx.stroke();
        ctx.restore();
      }

      canvas.toBlob(
        (blob) => {
          if (cancelled || !blob) return;
          setOutputBlob(blob);
          objUrl = URL.createObjectURL(blob);
          setPreviewUrl(objUrl);
        },
        format,
        format === 'image/png' ? undefined : quality / 100
      );
    };
    img.src = fileUrl;

    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [item, fileUrl, format, quality, resize, crop, rotate, flipH, flipV, strokes]);

  const ext = format === 'image/webp' ? 'webp' : format === 'image/jpeg' ? 'jpg' : 'png';
  const baseName = (item?.fileName || 'image').replace(/\.[^.]+$/, '');
  const outName = `${baseName}-edited.${ext}`;
  const origSize = item?.fileSize || 0;
  const newSize = outputBlob?.size || 0;
  const savedPct = origSize > 0 && newSize > 0 ? Math.round(((origSize - newSize) / origSize) * 100) : 0;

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
                <ImageIcon className="h-4 w-4 text-[var(--tray-accent)]" />
                <h2 className="font-display text-xl leading-none text-[var(--tray-ink)]">
                  Image Tools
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

            <div className="space-y-4">
              {previewUrl && (
                <div className="relative flex items-center justify-center overflow-hidden rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Preview"
                    draggable={false}
                    onPointerDown={(e) => {
                      if (!annotateMode) return;
                      drawingRef.current = true;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pt = {
                        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
                        y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
                      };
                      setStrokes((prev) => [
                        ...prev,
                        { color: penColor, highlighter, points: [pt] },
                      ]);
                    }}
                    onPointerMove={(e) => {
                      if (!annotateMode || !drawingRef.current) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pt = {
                        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
                        y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
                      };
                      setStrokes((prev) => {
                        if (prev.length === 0) return prev;
                        const next = [...prev];
                        const last = next[next.length - 1];
                        next[next.length - 1] = { ...last, points: [...last.points, pt] };
                        return next;
                      });
                    }}
                    onPointerUp={() => {
                      drawingRef.current = false;
                    }}
                    onPointerLeave={() => {
                      drawingRef.current = false;
                    }}
                    className={`max-h-48 w-auto select-none rounded-lg object-contain ${
                      annotateMode ? 'cursor-crosshair touch-none' : ''
                    }`}
                  />
                </div>
              )}

              {/* Crop & Annotate */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1">
                  <Crop className="h-3.5 w-3.5 text-[var(--tray-muted)]" />
                  {(['original', '1:1', '16:9', '4:3'] as CropPreset[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCrop(c)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        crop === c
                          ? 'border-[var(--tray-accent)] bg-[var(--tray-accent)]/15 text-[var(--tray-accent)]'
                          : 'border-[var(--tray-border)] bg-[var(--tray-bg)] text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
                      }`}
                    >
                      {c === 'original' ? 'Original' : c}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setAnnotateMode((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    annotateMode
                      ? 'border-[var(--tray-accent)] bg-[var(--tray-accent)] text-[var(--tray-accent-fg)]'
                      : 'border-[var(--tray-border)] bg-[var(--tray-bg)] text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]'
                  }`}
                >
                  <Pencil className="h-3 w-3" />
                  {annotateMode ? 'Drawing' : 'Annotate'}
                </button>
              </div>

              {annotateMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    {PEN_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setPenColor(c)}
                        aria-label={`Color ${c}`}
                        className={`h-5 w-5 rounded-full border-2 ${
                          penColor === c ? 'border-[var(--tray-ink)] scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => setHighlighter((v) => !v)}
                      className={`ml-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        highlighter
                          ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                          : 'text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
                      }`}
                    >
                      {highlighter ? 'Highlighter' : 'Pen'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={strokes.length === 0}
                      onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)] disabled:opacity-40"
                    >
                      <Undo2 className="h-3 w-3" />
                      Undo
                    </button>
                    <button
                      type="button"
                      disabled={strokes.length === 0}
                      onClick={() => setStrokes([])}
                      className="rounded-md px-2 py-0.5 text-[11px] text-rose-500 hover:bg-rose-500/10 disabled:opacity-40"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                EXIF &amp; GPS metadata stripped on export
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 block font-medium text-[var(--tray-muted)]">Format</label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as OutputFormat)}
                    className="w-full rounded-lg border border-[var(--tray-border)] bg-[var(--tray-bg)] px-2.5 py-1.5 text-[var(--tray-ink)] focus:outline-none"
                  >
                    <option value="image/webp">WebP (Smallest)</option>
                    <option value="image/jpeg">JPEG</option>
                    <option value="image/png">PNG (Lossless)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[var(--tray-muted)]">Resize</label>
                  <select
                    value={resize}
                    onChange={(e) => setResize(e.target.value as ResizePreset)}
                    className="w-full rounded-lg border border-[var(--tray-border)] bg-[var(--tray-bg)] px-2.5 py-1.5 text-[var(--tray-ink)] focus:outline-none"
                  >
                    <option value="100">Original (100%)</option>
                    <option value="75">75% scale</option>
                    <option value="50">50% scale</option>
                    <option value="1200">Max 1200px</option>
                    <option value="800">Max 800px</option>
                  </select>
                </div>
              </div>

              {format !== 'image/png' && (
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-[var(--tray-muted)]">Quality</span>
                    <span className="font-mono text-[var(--tray-ink)]">{quality}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={95}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="w-full accent-[var(--tray-accent)]"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRotate((r) => (r + 90) % 360)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--tray-border)] bg-[var(--tray-bg)] px-2.5 py-1.5 text-xs text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    Rotate 90°
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipH((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                      flipH
                        ? 'border-[var(--tray-accent)] bg-[var(--tray-surface-2)] text-[var(--tray-ink)]'
                        : 'border-[var(--tray-border)] bg-[var(--tray-bg)] text-[var(--tray-ink)]'
                    }`}
                  >
                    <FlipHorizontal className="h-3.5 w-3.5" />
                    Flip H
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipV((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                      flipV
                        ? 'border-[var(--tray-accent)] bg-[var(--tray-surface-2)] text-[var(--tray-ink)]'
                        : 'border-[var(--tray-border)] bg-[var(--tray-bg)] text-[var(--tray-ink)]'
                    }`}
                  >
                    <FlipVertical className="h-3.5 w-3.5" />
                    Flip V
                  </button>
                </div>

                {newSize > 0 && (
                  <span className="font-mono text-[11px] text-[var(--tray-muted)]">
                    {formatBytes(origSize)} → <strong className="text-[var(--tray-ink)]">{formatBytes(newSize)}</strong>
                    {savedPct > 0 ? ` (-${savedPct}%)` : ''}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--tray-border)] pt-3">
                {previewUrl && (
                  <a
                    href={previewUrl}
                    download={outName}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs font-medium text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                )}
                <button
                  type="button"
                  disabled={!outputBlob || saving}
                  onClick={async () => {
                    if (!outputBlob) return;
                    setSaving(true);
                    try {
                      const file = new File([outputBlob], outName, { type: format });
                      await onSaveNew(file);
                      onToast(`Saved ${outName}`);
                      onClose();
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--tray-accent)] px-4 py-2 text-xs font-medium text-[var(--tray-accent-fg)] hover:bg-[var(--tray-accent-hover)] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save to Tray'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
