'use client';

import { Cloud, HardDrive, X } from 'lucide-react';

export function SetupModal({
  open,
  mode,
  userEmail,
  onClose,
}: {
  open: boolean;
  mode: 'local' | 'supabase';
  userEmail?: string | null;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {mode === 'supabase' ? (
              <Cloud className="h-5 w-5 text-indigo-500" />
            ) : (
              <HardDrive className="h-5 w-5 text-emerald-500" />
            )}
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {mode === 'supabase' ? 'Supabase Live Sync' : 'Local Server Mode'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'supabase' ? (
          <div className="space-y-3 text-sm text-zinc-600 dark:text-zinc-300">
            <p>
              Connected to Supabase Postgres Realtime &amp; Storage
              {userEmail ? ` as ${userEmail}` : ''}.
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              All notes, screenshots, and files sync automatically across your iPhone, iPad, Mac,
              and Windows devices.
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-sm text-zinc-600 dark:text-zinc-300">
            <p>
              Tray is running in <strong>Local Server Mode</strong>. Items and uploaded files are
              saved in <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">.tray-data/</code> and
              sync live across open tabs on your network.
            </p>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                Ready for cross-network cloud sync?
              </p>
              <ol className="mt-1.5 list-inside list-decimal space-y-1 text-zinc-500 dark:text-zinc-400">
                <li>Run <code className="text-zinc-700 dark:text-zinc-300">supabase/schema.sql</code> in Supabase SQL Editor.</li>
                <li>Enable Google OAuth in Supabase Authentication.</li>
                <li>Copy <code className="text-zinc-700 dark:text-zinc-300">.env.example</code> to <code className="text-zinc-700 dark:text-zinc-300">.env.local</code> and add your keys.</li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
