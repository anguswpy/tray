'use client';

import { Download, X } from 'lucide-react';
import { useEffect } from 'react';

export function LightboxModal({
  src,
  title,
  downloadHref,
  onClose,
}: {
  src: string | null;
  title?: string | null;
  downloadHref?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] max-w-4xl flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex w-full items-center justify-between gap-4 text-white">
          <span className="truncate text-sm font-medium">{title || 'Image preview'}</span>
          <div className="flex items-center gap-2">
            {downloadHref && (
              <a
                href={downloadHref}
                download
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
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={title || 'Preview'}
          className="max-h-[80vh] max-w-full rounded-xl object-contain shadow-2xl"
        />
      </div>
    </div>
  );
}
