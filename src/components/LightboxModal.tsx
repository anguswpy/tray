'use client';

import { Download, ExternalLink, FileText, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { ItemKind } from '@/lib/types';

export function LightboxModal({
  src,
  title,
  downloadHref,
  kind = 'image',
  mimeType,
  onClose,
}: {
  src: string | null;
  title?: string | null;
  downloadHref?: string;
  kind?: ItemKind;
  mimeType?: string | null;
  onClose: () => void;
}) {
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);

  const isTextFile =
    kind === 'file' &&
    Boolean(
      mimeType?.startsWith('text/') ||
        mimeType === 'application/json' ||
        /\.(txt|md|json|csv|ts|tsx|js|jsx|py|yaml|yml|xml|log)$/i.test(title || '')
    );

  useEffect(() => {
    if (!src) return;
    setTextPreview(null);
    setZoom(1);
    if (isTextFile) {
      fetch(src)
        .then((r) => r.text())
        .then((t) => setTextPreview(t.slice(0, 100_000)))
        .catch(() => setTextPreview(null));
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, isTextFile, onClose]);

  const isPdf = kind === 'pdf' || mimeType === 'application/pdf';
  const isVideo = Boolean(mimeType?.startsWith('video/'));
  const isAudio = Boolean(mimeType?.startsWith('audio/'));

  return (
    <AnimatePresence>
      {src && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="relative flex max-h-[92vh] w-full max-w-5xl flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex w-full items-center justify-between gap-4 text-white">
              <span className="truncate text-sm font-medium">{title || 'Preview'}</span>
              <div className="flex items-center gap-2">
                {!isPdf && !isVideo && !isAudio && !isTextFile && (
                  <button
                    type="button"
                    onClick={() => setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
                    className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                  >
                    {zoom}x
                  </button>
                )}
                {isPdf && (
                  <a
                    href={src}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    New tab
                  </a>
                )}
                {downloadHref && (
                  <a
                    href={downloadHref}
                    download={title || undefined}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20"
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isPdf ? (
              <iframe
                src={src}
                title={title || 'PDF Preview'}
                className="h-[80vh] w-full rounded-xl border border-white/10 bg-white shadow-2xl"
              />
            ) : isVideo ? (
              <video
                src={src}
                controls
                autoPlay
                className="max-h-[80vh] max-w-full rounded-xl shadow-2xl"
              />
            ) : isAudio ? (
              <div className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-900 p-6 text-center">
                <audio src={src} controls className="w-full" />
              </div>
            ) : isTextFile ? (
              <pre className="max-h-[80vh] w-full overflow-auto rounded-xl border border-white/10 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100 shadow-2xl">
                <code>{textPreview ?? 'Loading preview...'}</code>
              </pre>
            ) : kind === 'image' ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={src}
                alt={title || 'Preview'}
                className="max-h-[80vh] max-w-full rounded-xl object-contain shadow-2xl"
              />
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/15 bg-zinc-900 p-8 text-center text-white">
                <FileText className="h-10 w-10 text-zinc-400" />
                <p className="text-sm font-medium">{title || 'File'}</p>
                <p className="text-xs text-zinc-400">
                  Inline preview is not available for this binary file type.
                </p>
                {downloadHref && (
                  <a
                    href={downloadHref}
                    download={title || undefined}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-zinc-900 hover:bg-zinc-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download file
                  </a>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
