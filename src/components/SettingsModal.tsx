'use client';

import {
  Archive,
  Cloud,
  HardDrive,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';

type ThemeChoice = 'light' | 'dark' | 'system';

export function SettingsModal({
  open,
  onClose,
  mode,
  userEmail,
  showArchive,
  archiveCount,
  onToggleArchive,
  onSignOut,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'local' | 'supabase' | 'guest';
  userEmail?: string | null;
  showArchive: boolean;
  archiveCount: number;
  onToggleArchive: () => void;
  onSignOut?: () => void;
}) {
  const [theme, setTheme] = useState<ThemeChoice>('system');

  useEffect(() => {
    if (!open) return;
    const stored = localStorage.getItem('tray-theme');
    if (stored === 'light' || stored === 'dark') {
      setTheme(stored);
    } else {
      setTheme('system');
    }
  }, [open]);

  if (!open) return null;

  const applyTheme = (choice: ThemeChoice) => {
    setTheme(choice);
    if (choice === 'dark') {
      document.documentElement.classList.add('dark');
      localStorage.setItem('tray-theme', 'dark');
    } else if (choice === 'light') {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('tray-theme', 'light');
    } else {
      localStorage.removeItem('tray-theme');
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  };

  return (
    <div
      className="animate-tray-fade fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-tray-modal pb-safe w-full max-w-md rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-xl sm:rounded-2xl sm:pb-5 dark:border-zinc-800 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Appearance */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Appearance
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-950">
              {(
                [
                  { id: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
                  { id: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
                  { id: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyTheme(opt.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    theme === opt.id
                      ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Archive */}
          <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex items-center gap-2.5">
              <Archive className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Archive
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {archiveCount} archived {archiveCount === 1 ? 'item' : 'items'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onToggleArchive();
                onClose();
              }}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {showArchive ? 'Back to Tray' : 'View Archive'}
            </button>
          </div>

          {/* Sync & Cloud */}
          <div className="rounded-xl border border-zinc-200 p-3.5 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {mode === 'supabase' ? (
                  <Cloud className="h-4 w-4 text-indigo-500" />
                ) : (
                  <HardDrive className="h-4 w-4 text-emerald-500" />
                )}
                <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {mode === 'supabase'
                    ? 'Supabase Live Sync'
                    : mode === 'guest'
                    ? 'Guest Mode (This Browser)'
                    : 'Local Server Mode'}
                </span>
              </div>
              {mode === 'guest' && (
                <a
                  href="/login"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#D9532F] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#C24523] dark:bg-[#F06449] dark:text-[#111010]"
                >
                  Sign in
                </a>
              )}
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              )}
            </div>
            {mode === 'supabase' ? (
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                Synced{userEmail ? ` as ${userEmail}` : ''} across all your devices.
              </p>
            ) : (
              <div className="mt-2 space-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <p>
                  Saved locally in <code className="rounded bg-zinc-100 px-1 py-0.5 dark:bg-zinc-800">.tray-data/</code> with live tab sync.
                </p>
                <p className="text-[11px]">
                  For cloud sync: run <code className="text-zinc-700 dark:text-zinc-300">supabase/schema.sql</code>, enable Google OAuth, and add keys to <code className="text-zinc-700 dark:text-zinc-300">.env.local</code>.
                </p>
              </div>
            )}
          </div>

          {/* Keyboard Shortcuts */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-zinc-100 bg-zinc-50/70 px-3.5 py-2.5 text-[11px] text-zinc-500 dark:border-zinc-800/70 dark:bg-zinc-950/60 dark:text-zinc-400">
            <div className="flex items-center justify-between">
              <span>Paste anywhere</span>
              <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 dark:border-zinc-700 dark:bg-zinc-900">⌘V</kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Search</span>
              <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 dark:border-zinc-700 dark:bg-zinc-900">/</kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>New note</span>
              <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 dark:border-zinc-700 dark:bg-zinc-900">N</kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Close</span>
              <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 dark:border-zinc-700 dark:bg-zinc-900">Esc</kbd>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
