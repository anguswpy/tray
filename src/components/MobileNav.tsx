'use client';

import {
  Archive,
  Cloud,
  Code2,
  FileText,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Inbox,
  Link2,
  SlidersHorizontal,
  StickyNote,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { ItemKind, ViewMode } from '@/lib/types';

export function MobileNav({
  view,
  onViewChange,
  onScrollToComposer,
  sharedCount,
  archiveCount,
  kindFilter,
  onKindFilterChange,
  activeTag,
  onTagChange,
  allTags,
  mode,
  onOpenSetup,
}: {
  view: ViewMode;
  onViewChange: (v: ViewMode) => void;
  onScrollToComposer: () => void;
  sharedCount: number;
  archiveCount: number;
  kindFilter: ItemKind | 'all';
  onKindFilterChange: (k: ItemKind | 'all') => void;
  activeTag: string | null;
  onTagChange: (tag: string | null) => void;
  allTags: string[];
  mode: 'local' | 'supabase';
  onOpenSetup: () => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const hasActiveFilter =
    kindFilter !== 'all' || activeTag !== null || view === 'archive';

  const typeFilters: { id: ItemKind | 'all'; label: string; icon: React.ReactNode }[] = [
    { id: 'all', label: 'All', icon: null },
    { id: 'markdown', label: 'Notes', icon: <StickyNote className="h-3.5 w-3.5" /> },
    { id: 'code', label: 'Code', icon: <Code2 className="h-3.5 w-3.5" /> },
    { id: 'link', label: 'Links', icon: <Link2 className="h-3.5 w-3.5" /> },
    { id: 'image', label: 'Images', icon: <ImageIcon className="h-3.5 w-3.5" /> },
    { id: 'file', label: 'Files', icon: <FileText className="h-3.5 w-3.5" /> },
  ];

  return (
    <>
      {/* Filter & Secondary Sheet */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-xs lg:hidden"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="pb-safe w-full max-w-md rounded-t-3xl border-t border-zinc-200 bg-white/95 p-5 shadow-2xl backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Filter &amp; Views
              </span>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                aria-label="Close filter sheet"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Type Filters */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  Types
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {typeFilters.map((f) => {
                    const active = kindFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          onKindFilterChange(f.id);
                          setSheetOpen(false);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                            : 'border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                        }`}
                      >
                        {f.icon}
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tags */}
              {allTags.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                      Tags
                    </p>
                    {activeTag && (
                      <button
                        type="button"
                        onClick={() => onTagChange(null)}
                        className="text-xs text-indigo-500 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {allTags.map((tag) => {
                      const active = activeTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            onTagChange(active ? null : tag);
                            setSheetOpen(false);
                          }}
                          className={`rounded-full px-3 py-1 text-xs transition ${
                            active
                              ? 'bg-indigo-600 text-white'
                              : 'border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                          }`}
                        >
                          #{tag}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Secondary Actions: Sync Status & Archive */}
              <div className="flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setSheetOpen(false);
                    onOpenSetup();
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
                >
                  {mode === 'supabase' ? (
                    <Cloud className="h-3.5 w-3.5 text-indigo-500" />
                  ) : (
                    <HardDrive className="h-3.5 w-3.5 text-emerald-500" />
                  )}
                  {mode === 'supabase' ? 'Supabase Live' : 'Local Sync'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onViewChange(view === 'archive' ? 'active' : 'archive');
                    setSheetOpen(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    view === 'archive'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Archive className="h-3.5 w-3.5" />
                  {view === 'archive' ? 'Back to Tray' : `Archive (${archiveCount})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Frosted Pill Dock */}
      <nav
        aria-label="Mobile navigation"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 lg:hidden"
      >
        <div className="flex items-center gap-1 rounded-full border border-zinc-200/80 bg-white/80 p-1.5 shadow-xl shadow-black/10 backdrop-blur-xl dark:border-zinc-700/70 dark:bg-zinc-900/80 dark:shadow-black/40">
          <button
            type="button"
            onClick={() => {
              if (view === 'active') {
                onScrollToComposer();
              } else {
                onViewChange('active');
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition ${
              view === 'active'
                ? 'bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            Tray
          </button>

          <button
            type="button"
            onClick={() => onViewChange('shared')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition ${
              view === 'shared'
                ? 'bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Public
            {sharedCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                  view === 'shared'
                    ? 'bg-white/20 text-white dark:bg-zinc-900/15 dark:text-zinc-900'
                    : 'bg-zinc-200/80 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                }`}
              >
                {sharedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="relative inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filter
            {hasActiveFilter && (
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
            )}
          </button>
        </div>
      </nav>
    </>
  );
}
