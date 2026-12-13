'use client';

import {
  Archive,
  Code2,
  FileText,
  Globe,
  Image as ImageIcon,
  Inbox,
  Link2,
  LogOut,
  StickyNote,
} from 'lucide-react';
import type { ItemKind, ViewMode } from '@/lib/types';

export function Sidebar({
  view,
  onViewChange,
  kindFilter,
  onKindFilterChange,
  activeTag,
  onTagChange,
  allTags,
  counts,
  mode,
  onOpenSetup,
  onSignOut,
}: {
  view: ViewMode;
  onViewChange: (v: ViewMode) => void;
  kindFilter: ItemKind | 'all';
  onKindFilterChange: (k: ItemKind | 'all') => void;
  activeTag: string | null;
  onTagChange: (tag: string | null) => void;
  allTags: string[];
  counts: { active: number; shared: number; archive: number };
  mode: 'local' | 'supabase';
  onOpenSetup: () => void;
  onSignOut?: () => void;
}) {
  const navItems: { id: ViewMode; label: string; icon: React.ReactNode; count: number }[] = [
    { id: 'active', label: 'Tray', icon: <Inbox className="h-4 w-4" />, count: counts.active },
    { id: 'shared', label: 'Public Links', icon: <Globe className="h-4 w-4" />, count: counts.shared },
  ];

  const typeFilters: { id: ItemKind | 'all'; label: string; icon: React.ReactNode }[] = [
    { id: 'all', label: 'All', icon: null },
    { id: 'markdown', label: 'Notes', icon: <StickyNote className="h-3.5 w-3.5" /> },
    { id: 'code', label: 'Code', icon: <Code2 className="h-3.5 w-3.5" /> },
    { id: 'link', label: 'Links', icon: <Link2 className="h-3.5 w-3.5" /> },
    { id: 'image', label: 'Images', icon: <ImageIcon className="h-3.5 w-3.5" /> },
    { id: 'file', label: 'Files', icon: <FileText className="h-3.5 w-3.5" /> },
  ];

  return (
    <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-zinc-200 bg-white/70 p-4 lg:flex dark:border-zinc-800 dark:bg-zinc-950/60">
      <div className="space-y-6">
        {/* Brand */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950">
              <Inbox className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Tray
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSetup}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                mode === 'supabase' ? 'bg-indigo-500' : 'bg-emerald-500'
              }`}
            />
            {mode === 'supabase' ? 'Supabase' : 'Local Sync'}
          </button>
        </div>

        {/* Primary Views */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onViewChange(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-50'
                    : 'text-zinc-600 hover:bg-zinc-100/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  {item.label}
                </span>
                <span className="text-xs text-zinc-400 dark:text-zinc-500">
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Type Filters */}
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Types
          </p>
          <div className="flex flex-wrap gap-1.5 px-2">
            {typeFilters.map((f) => {
              const active = kindFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onKindFilterChange(f.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                      : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900'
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
            <div className="mb-2 flex items-center justify-between px-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Tags
              </p>
              {activeTag && (
                <button
                  type="button"
                  onClick={() => onTagChange(null)}
                  className="text-[11px] text-indigo-500 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 px-2">
              {allTags.map((tag) => {
                const active = activeTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onTagChange(active ? null : tag)}
                    className={`rounded-full px-2.5 py-0.5 text-xs transition ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'border border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => onViewChange(view === 'archive' ? 'active' : 'archive')}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs font-medium transition ${
            view === 'archive'
              ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-50'
              : 'text-zinc-500 hover:bg-zinc-100/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <span className="flex items-center gap-2">
            <Archive className="h-3.5 w-3.5" />
            Archive
          </span>
          {counts.archive > 0 && (
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              {counts.archive}
            </span>
          )}
        </button>
        <div className="space-y-1 px-2 text-[11px] text-zinc-400 dark:text-zinc-500">
          <div className="flex justify-between">
            <span>Paste anywhere</span>
            <kbd className="rounded border border-zinc-200 px-1 dark:border-zinc-800">⌘V</kbd>
          </div>
          <div className="flex justify-between">
            <span>Search</span>
            <kbd className="rounded border border-zinc-200 px-1 dark:border-zinc-800">/</kbd>
          </div>
          <div className="flex justify-between">
            <span>New note</span>
            <kbd className="rounded border border-zinc-200 px-1 dark:border-zinc-800">N</kbd>
          </div>
        </div>
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        )}
      </div>
    </aside>
  );
}
