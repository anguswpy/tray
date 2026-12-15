'use client';

import { Check, Laptop, Paperclip, Pencil, Radio, Send, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes } from '@/lib/detect';
import type { NearbyPeer } from '@/lib/nearby';
import type { TrayItem } from '@/lib/types';

export function NearbyPanel({
  identity,
  peers,
  connected,
  sendingTo,
  transferProgress,
  transferState,
  preloadedItem,
  initialText = '',
  initialFiles = [],
  onSendToPeer,
  onSendFilesToPeer,
  onRenameDevice,
  onToast,
}: {
  identity: NearbyPeer | null;
  peers: NearbyPeer[];
  connected: boolean;
  sendingTo: string | null;
  transferProgress: number | null;
  transferState?: {
    direction: 'send' | 'receive';
    fileName: string;
    percent: number;
    currentIndex: number;
    totalFiles: number;
  } | null;
  preloadedItem: { item: TrayItem; fileUrl: string | null } | null;
  initialText?: string;
  initialFiles?: File[];
  onSendToPeer: (
    peerId: string,
    payload: {
      item?: TrayItem;
      fileUrl?: string | null;
      file?: File | null;
      text?: string;
      title?: string;
    }
  ) => Promise<void>;
  onSendFilesToPeer?: (peerId: string, files: File[]) => Promise<void>;
  onRenameDevice?: (newName: string) => Promise<void>;
  onToast: (text: string) => void;
}) {
  const [quickText, setQuickText] = useState(initialText);
  const [selectedFiles, setSelectedFiles] = useState<File[]>(initialFiles);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    if (initialText) setQuickText(initialText);
  }, [initialText]);

  useEffect(() => {
    if (initialFiles.length > 0) setSelectedFiles(initialFiles);
  }, [initialFiles]);

  const handleSend = async (peerId: string) => {
    try {
      if (preloadedItem) {
        await onSendToPeer(peerId, {
          item: preloadedItem.item,
          fileUrl: preloadedItem.fileUrl,
        });
        return;
      }
      if (selectedFiles.length > 0) {
        if (onSendFilesToPeer) {
          await onSendFilesToPeer(peerId, selectedFiles);
        } else {
          for (const f of selectedFiles) {
            await onSendToPeer(peerId, { file: f });
          }
        }
        setSelectedFiles([]);
        return;
      }
      if (quickText.trim()) {
        await onSendToPeer(peerId, {
          text: quickText.trim(),
          title: 'Nearby Note',
        });
        setQuickText('');
        return;
      }
      onToast('Enter text or attach a file first');
    } catch {
      onToast('Failed to send');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3.5 py-2.5 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              connected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          {editingName ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onRenameDevice?.(nameDraft);
                setEditingName(false);
              }}
              className="flex min-w-0 flex-1 items-center gap-1"
            >
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Device name (empty to reset)"
                autoFocus
                className="min-w-0 flex-1 rounded-md border border-[var(--tray-border)] bg-[var(--tray-surface)] px-2 py-0.5 text-xs text-[var(--tray-ink)] focus:border-[var(--tray-accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded p-1 text-emerald-600 hover:bg-[var(--tray-surface-2)]"
                aria-label="Save device name"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setEditingName(false)}
                className="rounded p-1 text-[var(--tray-muted)] hover:bg-[var(--tray-surface-2)]"
                aria-label="Cancel"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <>
              <span className="truncate font-medium text-[var(--tray-ink)]">
                {identity ? identity.name : 'Connecting...'}
              </span>
              {identity && onRenameDevice && (
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(identity.name);
                    setEditingName(true);
                  }}
                  title="Rename device"
                  className="rounded p-0.5 text-[var(--tray-muted)] hover:bg-[var(--tray-surface-2)] hover:text-[var(--tray-ink)]"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
            </>
          )}
        </div>
        <span className="shrink-0 text-[11px] text-[var(--tray-muted)]">
          {connected ? 'Discoverable' : 'Connecting'}
        </span>
      </div>

      {preloadedItem ? (
        <div className="rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3.5 py-2.5 text-xs">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--tray-muted)]">
            Ready to send
          </p>
          <p className="mt-1 truncate font-medium text-[var(--tray-ink)]">
            {preloadedItem.item.fileName || preloadedItem.item.title || 'Tray item'}
          </p>
          {preloadedItem.item.fileSize ? (
            <p className="text-[11px] text-[var(--tray-muted)]">
              {formatBytes(preloadedItem.item.fileSize)}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <textarea
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            rows={2}
            placeholder="Type a quick note or link to send..."
            className="w-full resize-none rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs text-[var(--tray-ink)] placeholder:text-[var(--tray-muted)] focus:border-[var(--tray-accent)] focus:outline-none"
          />
          <div className="flex items-center justify-between">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--tray-border)] bg-[var(--tray-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--tray-ink)] hover:bg-[var(--tray-surface-2)]">
              <Paperclip className="h-3.5 w-3.5" />
              {selectedFiles.length === 0
                ? 'Attach files'
                : selectedFiles.length === 1
                ? selectedFiles[0].name
                : `${selectedFiles.length} files selected`}
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []))}
              />
            </label>
            {selectedFiles.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedFiles([])}
                className="text-[11px] text-[var(--tray-muted)] hover:underline"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {transferState && (
        <div className="space-y-1 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="truncate font-medium text-[var(--tray-ink)]">
              {transferState.direction === 'send' ? 'Sending' : 'Receiving'}{' '}
              {transferState.fileName}
              {transferState.totalFiles > 1
                ? ` (${transferState.currentIndex}/${transferState.totalFiles})`
                : ''}
            </span>
            <span className="font-mono text-[11px] text-[var(--tray-muted)]">
              {transferState.percent}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--tray-surface-2)]">
            <div
              className="h-full bg-[var(--tray-accent)] transition-all duration-150"
              style={{ width: `${transferState.percent}%` }}
            />
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--tray-muted)]">
          Nearby Devices ({peers.length})
        </p>
        {peers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--tray-border)] px-4 py-6 text-center text-xs text-[var(--tray-muted)]">
            <Radio className="mx-auto mb-2 h-5 w-5 opacity-60" />
            Open Tray on another device or tab to see it here.
          </div>
        ) : (
          <div className="space-y-1.5">
            {peers.map((peer) => {
              const isSending = sendingTo === peer.id;
              return (
                <div
                  key={peer.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    {peer.device === 'Mobile' ? (
                      <Smartphone className="h-4 w-4 text-[var(--tray-accent)]" />
                    ) : (
                      <Laptop className="h-4 w-4 text-[var(--tray-accent)]" />
                    )}
                    <div>
                      <p className="text-xs font-medium text-[var(--tray-ink)]">
                        {peer.name}
                      </p>
                      <p className="text-[11px] text-[var(--tray-muted)]">
                        {peer.device}
                        {peers.filter((p) => p.name === peer.name).length > 1
                          ? ` · #${peer.id.slice(0, 4)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(sendingTo)}
                    onClick={() => handleSend(peer.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tray-accent)] px-3 py-1.5 text-xs font-medium text-[var(--tray-accent-fg)] hover:bg-[var(--tray-accent-hover)] disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" />
                    {isSending
                      ? transferProgress !== null
                        ? `${transferProgress}%`
                        : 'Waiting...'
                      : 'Send'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
