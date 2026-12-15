'use client';

import {
  Check,
  Copy,
  ExternalLink,
  Flame,
  Globe,
  Radio,
  RefreshCw,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { NearbyPeer } from '@/lib/nearby';
import type { ShareExpiryOption, TrayItem } from '@/lib/types';
import { NearbyPanel } from './NearbyPanel';

export interface ShareModalNearbyProps {
  identity: NearbyPeer | null;
  peers: NearbyPeer[];
  connected: boolean;
  sendingTo: string | null;
  transferProgress: number | null;
  sendToPeer: (
    peerId: string,
    payload: {
      item?: TrayItem;
      fileUrl?: string | null;
      file?: File | null;
      text?: string;
      title?: string;
    }
  ) => Promise<void>;
  sendFilesToPeer?: (peerId: string, files: File[]) => Promise<void>;
  transferState?: {
    direction: 'send' | 'receive';
    fileName: string;
    percent: number;
    currentIndex: number;
    totalFiles: number;
  } | null;
  renameDevice?: (newName: string) => Promise<void>;
}

export function ShareModal({
  open,
  item,
  fileUrl = null,
  initialTab = 'link',
  initialNearbyText = '',
  initialNearbyFiles = [],
  defaultShareExpiry = '24h',
  mode = 'local',
  onClose,
  onUpdated,
  nearby,
  onToast,
}: {
  open: boolean;
  item: TrayItem | null;
  fileUrl?: string | null;
  initialTab?: 'link' | 'nearby';
  initialNearbyText?: string;
  initialNearbyFiles?: File[];
  defaultShareExpiry?: ShareExpiryOption;
  mode?: 'local' | 'supabase' | 'guest';
  onClose: () => void;
  onUpdated: (updated: TrayItem) => void;
  nearby: ShareModalNearbyProps;
  onToast: (text: string) => void;
}) {
  const [tab, setTab] = useState<'link' | 'nearby'>(initialTab);
  const [expiresIn, setExpiresIn] = useState<ShareExpiryOption>(defaultShareExpiry);
  const [burnAfterView, setBurnAfterView] = useState(false);
  const [customSlug, setCustomSlug] = useState('');
  const [passwordDraft, setPasswordDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(item ? initialTab : 'nearby');
    }
  }, [open, item, initialTab]);

  useEffect(() => {
    if (!item) return;
    setBurnAfterView(item.shareBurnAfterView);
    if (item.shareEnabled) {
      if (!item.shareExpiresAt) {
        setExpiresIn('never');
      } else {
        const diffHours =
          (new Date(item.shareExpiresAt).getTime() - Date.now()) / (1000 * 60 * 60);
        if (diffHours <= 2) setExpiresIn('1h');
        else if (diffHours <= 36) setExpiresIn('24h');
        else setExpiresIn('7d');
      }
    } else {
      setExpiresIn('24h');
    }
  }, [item]);

  const shareUrl =
    item?.shareEnabled && item?.shareToken && typeof window !== 'undefined'
      ? `${window.location.origin}/s/${item.shareToken}`
      : null;

  useEffect(() => {
    if (!shareUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(shareUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#09090b', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [shareUrl]);

  if (!open) return null;

  const updateShare = async (patch: {
    enabled: boolean;
    expiresIn?: ShareExpiryOption;
    burnAfterView?: boolean;
    regenerate?: boolean;
    password?: string | null;
    customSlug?: string | null;
  }) => {
    if (!item) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/items/${item.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not update share settings');
      }
      onUpdated(data.item);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update share settings');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    onToast('Share link copied');
    setTimeout(() => setCopied(false), 1800);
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
            {tab === 'nearby' ? (
              <Radio className="h-4 w-4 text-[var(--tray-accent)]" />
            ) : (
              <Globe className="h-4 w-4 text-[var(--tray-accent)]" />
            )}
            <h2 className="font-display text-xl leading-none text-[var(--tray-ink)]">
              {tab === 'nearby' ? 'Nearby Drop' : 'Public Link'}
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

        {item && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab('link')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                tab === 'link'
                  ? 'bg-[var(--tray-surface)] text-[var(--tray-ink)] shadow-xs'
                  : 'text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Public Link
            </button>
            <button
              type="button"
              onClick={() => setTab('nearby')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                tab === 'nearby'
                  ? 'bg-[var(--tray-surface)] text-[var(--tray-ink)] shadow-xs'
                  : 'text-[var(--tray-muted)] hover:text-[var(--tray-ink)]'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              Nearby Drop
            </button>
          </div>
        )}

        {tab === 'nearby' ? (
          <NearbyPanel
            identity={nearby.identity}
            peers={nearby.peers}
            connected={nearby.connected}
            sendingTo={nearby.sendingTo}
            transferProgress={nearby.transferProgress}
            transferState={nearby.transferState}
            preloadedItem={item ? { item, fileUrl } : null}
            initialText={initialNearbyText}
            initialFiles={initialNearbyFiles}
            onSendToPeer={nearby.sendToPeer}
            onSendFilesToPeer={nearby.sendFilesToPeer}
            onRenameDevice={nearby.renameDevice}
            onToast={onToast}
          />
        ) : (
        <div className="space-y-4">
          {mode === 'guest' ? (
            <div className="space-y-3 rounded-xl border border-[#E6E1D6] bg-[#F7F5F0] p-4 text-sm dark:border-[#2B2826] dark:bg-[#111010]">
              <p className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">
                Sign in to create public links
              </p>
              <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">
                In Guest Mode, items are saved locally in this browser. Sign in with Google or
                Magic Link to generate public share URLs, QR codes, and sync across devices.
              </p>
              <a
                href="/login"
                className="inline-flex w-full items-center justify-center rounded-xl bg-[#D9532F] px-4 py-2 text-xs font-medium text-white hover:bg-[#C24523] dark:bg-[#F06449] dark:text-[#111010]"
              >
                Sign in to share
              </a>
            </div>
          ) : (
            <>
          {/* Enable Public Link */}
          <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-950">
            <div>
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Public link
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Anyone with the link can view without signing in
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={item?.shareEnabled ?? false}
              disabled={saving || !item}
              onClick={() =>
                item &&
                updateShare({
                  enabled: !item.shareEnabled,
                  expiresIn,
                  burnAfterView,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                item?.shareEnabled
                  ? 'bg-emerald-500'
                  : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  item?.shareEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Expiration */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Expiration
            </label>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-950">
              {(
                [
                  { id: '1h', label: '1 hour' },
                  { id: '24h', label: '24 hours' },
                  { id: '7d', label: '7 days' },
                  { id: 'never', label: 'Never' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setExpiresIn(opt.id);
                    if (item?.shareEnabled) {
                      updateShare({
                        enabled: true,
                        expiresIn: opt.id,
                        burnAfterView,
                      });
                    }
                  }}
                  className={`rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                    expiresIn === opt.id
                      ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Burn after first view */}
          <div className="flex items-center justify-between rounded-xl border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
            <div className="flex items-start gap-2.5">
              <Flame className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Burn after first view
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Link self-destructs after the recipient reveals it once
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={burnAfterView}
              disabled={saving}
              onClick={() => {
                const next = !burnAfterView;
                setBurnAfterView(next);
                if (item?.shareEnabled) {
                  updateShare({
                    enabled: true,
                    expiresIn,
                    burnAfterView: next,
                  });
                }
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                burnAfterView ? 'bg-amber-500' : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  burnAfterView ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {shareUrl && (
            <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-800 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  title="Open public link"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              {qrDataUrl && (
                <div className="flex flex-col items-center gap-2 pt-1">
                  <div className="rounded-xl border border-zinc-200 bg-white p-2 shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt="Share QR Code"
                      className="h-36 w-36"
                    />
                  </div>
                  <div className="w-full space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-zinc-500">/s/</span>
                      <input
                        type="text"
                        value={customSlug}
                        onChange={(e) => setCustomSlug(e.target.value)}
                        placeholder={item?.shareToken || 'custom-slug'}
                        className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        disabled={saving || !customSlug.trim()}
                        onClick={async () => {
                          await updateShare({ enabled: true, customSlug: customSlug.trim() });
                          setCustomSlug('');
                        }}
                        className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        Set slug
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="password"
                        value={passwordDraft}
                        onChange={(e) => setPasswordDraft(e.target.value)}
                        placeholder={
                          item?.sharePasswordProtected
                            ? 'Password set (enter new to change)'
                            : 'Optional passphrase'
                        }
                        className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs text-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        disabled={saving || !passwordDraft.trim()}
                        onClick={async () => {
                          await updateShare({ enabled: true, password: passwordDraft.trim() });
                          setPasswordDraft('');
                          onToast('Password set');
                        }}
                        className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        Lock
                      </button>
                      {item?.sharePasswordProtected && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            await updateShare({ enabled: true, password: null });
                            onToast('Password removed');
                          }}
                          className="rounded-lg px-2 py-1 text-xs text-rose-500 hover:bg-rose-500/10"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex w-full items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>
                      {item?.shareViews ?? 0} {item?.shareViews === 1 ? 'view' : 'views'}
                      {item?.shareBurnedAt
                        ? ' · Burned'
                        : item?.shareExpiresAt
                        ? ` · Expires ${new Date(item.shareExpiresAt).toLocaleDateString()}`
                        : ' · Never expires'}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        updateShare({
                          enabled: true,
                          expiresIn,
                          burnAfterView,
                          regenerate: true,
                        })
                      }
                      className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Regenerate link
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          </>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
