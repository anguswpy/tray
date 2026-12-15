'use client';

import {
  Cloud,
  HardDrive,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Settings,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import {
  DEFAULT_PREFS,
  loadPreferences,
  savePreferences,
  type TrayPreferences,
} from '@/lib/preferences';

type ThemeChoice = 'light' | 'dark' | 'system';
type PaletteChoice = 'studio' | 'nordic' | 'matcha' | 'mono' | 'rose';

const PALETTES: {
  id: PaletteChoice;
  label: string;
  bg: string;
  accent: string;
}[] = [
  { id: 'studio', label: 'Studio', bg: '#F7F5F0', accent: '#D9532F' },
  { id: 'nordic', label: 'Nordic', bg: '#F3F6FA', accent: '#2563EB' },
  { id: 'matcha', label: 'Matcha', bg: '#F3F6F2', accent: '#2F7D4F' },
  { id: 'mono', label: 'Mono', bg: '#FAFAFA', accent: '#171717' },
  { id: 'rose', label: 'Rose', bg: '#FAF4F4', accent: '#C84B61' },
];

export function SettingsModal({
  open,
  onClose,
  mode,
  userEmail,
  onResetAll,
  onSignOut,
  deviceName = '',
  onRenameDevice,
  onPreferencesChange,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'local' | 'supabase' | 'guest';
  userEmail?: string | null;
  onResetAll: () => Promise<void>;
  onSignOut?: () => void;
  deviceName?: string;
  onRenameDevice?: (name: string) => Promise<void>;
  onPreferencesChange?: (prefs: TrayPreferences) => void;
  onToast?: (msg: string) => void;
}) {
  const [theme, setTheme] = useState<ThemeChoice>('system');
  const [palette, setPalette] = useState<PaletteChoice>('studio');
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [nameDraft, setNameDraft] = useState(deviceName);
  const [prefs, setPrefs] = useState<TrayPreferences>(DEFAULT_PREFS);

  useEffect(() => {
    if (!open) {
      setConfirmReset(false);
      return;
    }
    const stored = localStorage.getItem('tray-theme');
    if (stored === 'light' || stored === 'dark') {
      setTheme(stored);
    } else {
      setTheme('system');
    }
    const storedPalette = localStorage.getItem('tray-palette') as PaletteChoice | null;
    if (storedPalette && PALETTES.some((p) => p.id === storedPalette)) {
      setPalette(storedPalette);
    } else {
      setPalette('studio');
    }
    setNameDraft(deviceName);
    setPrefs(loadPreferences());
  }, [open, deviceName]);

  const updatePrefs = (patch: Partial<TrayPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePreferences(next);
    onPreferencesChange?.(next);
  };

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

  const applyPalette = (choice: PaletteChoice) => {
    setPalette(choice);
    document.documentElement.dataset.theme = choice;
    localStorage.setItem('tray-palette', choice);
  };

  return (
    <AnimatePresence>
      {open && (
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
                <Settings className="h-4 w-4 text-[var(--tray-accent)]" />
                <h2 className="font-display text-xl leading-none text-[var(--tray-ink)]">
                  Settings
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-[var(--tray-muted)] transition hover:bg-[var(--tray-surface-2)] hover:text-[var(--tray-ink)]"
                aria-label="Close settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Appearance */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--tray-muted)]">
                  Appearance
                </label>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-1">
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
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition active:scale-[0.97] ${
                        theme === opt.id
                          ? 'bg-[var(--tray-surface)] text-[var(--tray-ink)] shadow-xs'
                          : 'text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
                      }`}
                    >
                      {opt.icon}
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Color Theme */}
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--tray-muted)]">
                  <Palette className="h-3.5 w-3.5" />
                  Theme
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {PALETTES.map((p) => {
                    const active = palette === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPalette(p.id)}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-medium transition active:scale-[0.96] ${
                          active
                            ? 'border-[var(--tray-accent)] bg-[var(--tray-surface-2)] text-[var(--tray-ink)] shadow-xs'
                            : 'border-[var(--tray-border)] bg-[var(--tray-bg)] text-[var(--tray-muted)] hover:border-[var(--tray-border-hover)] hover:text-[var(--tray-ink)]'
                        }`}
                      >
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-full border border-black/10 shadow-2xs"
                          style={{ backgroundColor: p.bg }}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: p.accent }}
                          />
                        </span>
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Device Name (Nearby Drop) */}
              {onRenameDevice && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--tray-muted)]">
                    Device Name (Nearby Drop)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      placeholder="e.g. Angus's MacBook"
                      className="min-w-0 flex-1 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-1.5 text-xs text-[var(--tray-ink)] placeholder:text-[var(--tray-muted)] focus:border-[var(--tray-accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await onRenameDevice(nameDraft);
                        onToast?.('Device name updated');
                      }}
                      className="shrink-0 rounded-xl bg-[var(--tray-accent)] px-3 py-1.5 text-xs font-medium text-[var(--tray-accent-fg)] transition hover:bg-[var(--tray-accent-hover)]"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onRenameDevice('');
                        onToast?.('Device name reset');
                      }}
                      className="shrink-0 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--tray-muted)] transition hover:text-[var(--tray-ink)]"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              )}

              {/* Automation & Defaults */}
              <div className="space-y-2.5 rounded-xl border border-[var(--tray-border)] p-3.5">
                <p className="text-xs font-medium text-[var(--tray-muted)]">
                  Automation &amp; Defaults
                </p>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--tray-ink)]">Auto-cleanup unpinned</span>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Auto-cleanup days"
                      value={prefs.autoExpireDays}
                      onChange={(e) =>
                        updatePrefs({
                          autoExpireDays: e.target.value as TrayPreferences['autoExpireDays'],
                        })
                      }
                      className="rounded-lg border border-[var(--tray-border)] bg-[var(--tray-bg)] px-2 py-1 text-xs text-[var(--tray-ink)] focus:outline-none"
                    >
                      <option value="off">Off</option>
                      <option value="7">After 7 days</option>
                      <option value="14">After 14 days</option>
                      <option value="30">After 30 days</option>
                    </select>
                    {prefs.autoExpireDays !== 'off' && (
                      <select
                        aria-label="Auto-cleanup action"
                        value={prefs.autoExpireAction}
                        onChange={(e) =>
                          updatePrefs({
                            autoExpireAction: e.target.value as TrayPreferences['autoExpireAction'],
                          })
                        }
                        className="rounded-lg border border-[var(--tray-border)] bg-[var(--tray-bg)] px-2 py-1 text-xs text-[var(--tray-ink)] focus:outline-none"
                      >
                        <option value="archive">Archive</option>
                        <option value="delete">Delete</option>
                      </select>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--tray-ink)]">Default share expiry</span>
                  <select
                    aria-label="Default share expiry"
                    value={prefs.defaultShareExpiry}
                    onChange={(e) =>
                      updatePrefs({
                        defaultShareExpiry: e.target.value as TrayPreferences['defaultShareExpiry'],
                      })
                    }
                    className="rounded-lg border border-[var(--tray-border)] bg-[var(--tray-bg)] px-2 py-1 text-xs text-[var(--tray-ink)] focus:outline-none"
                  >
                    <option value="1h">1 hour</option>
                    <option value="24h">24 hours</option>
                    <option value="7d">7 days</option>
                    <option value="never">Never</option>
                  </select>
                </div>
                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--tray-ink)]">Pin new drops by default</span>
                  <input
                    type="checkbox"
                    checked={prefs.defaultPinOnDrop}
                    onChange={(e) => updatePrefs({ defaultPinOnDrop: e.target.checked })}
                    className="h-4 w-4 accent-[var(--tray-accent)]"
                  />
                </label>
              </div>

              {/* Sync & Cloud */}
              <div className="rounded-xl border border-[var(--tray-border)] p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {mode === 'supabase' ? (
                      <Cloud className="h-4 w-4 text-[var(--tray-accent)]" />
                    ) : mode === 'guest' ? (
                      <User className="h-4 w-4 text-[var(--tray-accent)]" />
                    ) : (
                      <HardDrive className="h-4 w-4 text-emerald-500" />
                    )}
                    <span className="text-sm font-medium text-[var(--tray-ink)]">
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
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--tray-accent)] px-2.5 py-1 text-xs font-medium text-[var(--tray-accent-fg)] transition hover:bg-[var(--tray-accent-hover)]"
                    >
                      Sign in
                    </a>
                  )}
                  {onSignOut && (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--tray-muted)] hover:bg-[var(--tray-surface-2)] hover:text-[var(--tray-ink)]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  )}
                </div>
                {mode === 'supabase' ? (
                  <p className="mt-1.5 text-xs text-[var(--tray-muted)]">
                    Synced{userEmail ? ` as ${userEmail}` : ''} across all your devices.
                  </p>
                ) : mode === 'guest' ? (
                  <p className="mt-1.5 text-xs text-[var(--tray-muted)]">
                    Items are saved locally in IndexedDB. Sign in anytime for cloud sync &amp; public links.
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-[var(--tray-muted)]">
                    Saved locally in <code className="rounded bg-[var(--tray-surface-2)] px-1 py-0.5">.tray-data/</code> with live tab sync.
                  </p>
                )}
              </div>

              {/* Keyboard Shortcuts */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3.5 py-2.5 text-[11px] text-[var(--tray-muted)]">
                <div className="flex items-center justify-between">
                  <span>Paste anywhere</span>
                  <kbd className="rounded border border-[var(--tray-border)] bg-[var(--tray-surface)] px-1.5 py-0.5">⌘V</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>Search</span>
                  <kbd className="rounded border border-[var(--tray-border)] bg-[var(--tray-surface)] px-1.5 py-0.5">/</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>New note</span>
                  <kbd className="rounded border border-[var(--tray-border)] bg-[var(--tray-surface)] px-1.5 py-0.5">N</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>Close</span>
                  <kbd className="rounded border border-[var(--tray-border)] bg-[var(--tray-surface)] px-1.5 py-0.5">Esc</kbd>
                </div>
              </div>

              {/* Reset Everything */}
              <div className="flex items-center justify-between rounded-xl border border-rose-200/70 bg-rose-50/40 px-3.5 py-2.5 dark:border-rose-900/40 dark:bg-rose-950/20">
                <div className="flex items-center gap-2">
                  <Trash2 className="h-4 w-4 text-rose-500" />
                  <div>
                    <p className="text-xs font-medium text-[var(--tray-ink)]">Reset everything</p>
                    <p className="text-[11px] text-[var(--tray-muted)]">
                      Reset items to starter examples &amp; restore defaults
                    </p>
                  </div>
                </div>
                {confirmReset ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={() => setConfirmReset(false)}
                      className="rounded-lg px-2 py-1 text-xs text-[var(--tray-muted)] hover:bg-[var(--tray-surface-2)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={async () => {
                        setResetting(true);
                        try {
                          await onResetAll();
                        } finally {
                          setResetting(false);
                          setConfirmReset(false);
                        }
                      }}
                      className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {resetting ? 'Resetting...' : 'Confirm reset'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="rounded-lg border border-rose-200 bg-[var(--tray-surface)] px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
