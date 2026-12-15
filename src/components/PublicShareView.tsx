'use client';

import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Flame,
  Inbox,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatBytes, formatRelativeTime } from '@/lib/detect';
import { renderMarkdownToHtml } from '@/lib/markdown';
import type { PublicShareResponse } from '@/lib/types';
import { ThemeToggle } from './ThemeToggle';

export function PublicShareView({
  token,
  initialData,
}: {
  token: string;
  initialData: PublicShareResponse;
}) {
  const [data, setData] = useState<PublicShareResponse>(initialData);
  const [revealing, setRevealing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handleReveal = async () => {
    setRevealing(true);
    try {
      const res = await fetch(`/api/share/${token}`, { method: 'POST' });
      const next: PublicShareResponse = await res.json();
      setData(next);
    } finally {
      setRevealing(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return;
    setRevealing(true);
    setPasswordError(null);
    try {
      const res = await fetch(`/api/share/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const next = (await res.json()) as PublicShareResponse & { error?: string };
      if (!res.ok || next.status === 'requires_password') {
        setPasswordError(next.error || 'Incorrect password');
      } else {
        setData(next);
      }
    } finally {
      setRevealing(false);
    }
  };

  const ticketQuery = data.downloadTicket
    ? `?ticket=${encodeURIComponent(data.downloadTicket)}`
    : '';
  const fileUrl = `/api/share/${token}/file${ticketQuery}`;
  const downloadUrl = `/api/share/${token}/file${
    ticketQuery ? `${ticketQuery}&download=1` : '?download=1'
  }`;

  const handleCopy = async () => {
    const item = data.item;
    if (!item) return;
    const text = item.url || item.content || item.title || '';
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-8 dark:bg-zinc-950">
      <header className="mx-auto mb-8 flex max-w-2xl items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950">
            <Inbox className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Tray
          </span>
          <span className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            Shared Item
          </span>
        </Link>
        <ThemeToggle />
      </header>

      <main className="mx-auto max-w-2xl">
        {data.status === 'not_found' && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <ShieldAlert className="mx-auto h-8 w-8 text-zinc-400" />
            <h1 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Share link not found
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              This link may have been disabled or deleted by the owner.
            </p>
          </div>
        )}

        {data.status === 'expired' && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <Clock className="mx-auto h-8 w-8 text-amber-500" />
            <h1 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              This share link has expired
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Ask the sender to generate a new link if you still need access.
            </p>
          </div>
        )}

        {data.status === 'burned' && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <Flame className="mx-auto h-8 w-8 text-amber-500" />
            <h1 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              This item has already been viewed and burned
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Burn-after-first-view links can only be opened once.
            </p>
          </div>
        )}

        {data.status === 'requires_password' && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/10 text-indigo-500">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Password-protected share
            </h1>
            <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              Enter the passphrase to view{' '}
              {data.preview?.title || data.preview?.fileName || 'this shared item'}.
            </p>
            <form onSubmit={handleUnlock} className="mx-auto mt-5 max-w-xs space-y-2.5">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter passphrase"
                autoFocus
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              {passwordError && (
                <p className="text-xs font-medium text-rose-500">{passwordError}</p>
              )}
              <button
                type="submit"
                disabled={revealing || !password.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                <Lock className="h-4 w-4" />
                {revealing ? 'Unlocking...' : 'Unlock'}
              </button>
            </form>
          </div>
        )}

        {data.status === 'requires_reveal' && (
          <div className="rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-xs dark:border-amber-900/50 dark:bg-zinc-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
              <Flame className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              One-time view link
            </h1>
            <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              {data.preview?.title || data.preview?.fileName || 'This shared item'} is set to{' '}
              <strong>burn after first view</strong>. Once you reveal it, the link will
              permanently self-destruct.
            </p>
            <button
              type="button"
              onClick={handleReveal}
              disabled={revealing}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Eye className="h-4 w-4" />
              {revealing ? 'Revealing...' : 'Reveal Once'}
            </button>
          </div>
        )}

        {data.status === 'ready' && data.item && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3 dark:border-zinc-800">
              <div>
                <h1 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {data.item.title || data.item.fileName || 'Shared from Tray'}
                </h1>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Shared {formatRelativeTime(data.item.createdAt)}
                  {data.item.shareBurnAfterView ? ' · Burned after this view' : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {data.item.kind !== 'file' &&
                  data.item.kind !== 'pdf' &&
                  data.item.kind !== 'image' && (
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  )}
                {(data.item.kind === 'image' ||
                  data.item.kind === 'pdf' ||
                  data.item.kind === 'file') && (
                  <a
                    href={downloadUrl}
                    download
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                )}
              </div>
            </div>

            {data.item.kind === 'image' && (
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={fileUrl}
                  alt={data.item.title || 'Shared image'}
                  className="mx-auto max-h-[70vh] w-auto object-contain"
                />
              </div>
            )}

            {(data.item.kind === 'pdf' || data.item.kind === 'file') && (
              <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center gap-3">
                  <FileText className="h-6 w-6 text-indigo-500" />
                  <div>
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {data.item.fileName}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {formatBytes(data.item.fileSize)}
                    </p>
                  </div>
                </div>
                <a
                  href={fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  Open
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}

            {data.item.kind === 'link' && data.item.url && (
              <a
                href={data.item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 p-4 hover:border-indigo-300 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <span className="truncate text-sm font-medium text-indigo-600 dark:text-indigo-400">
                  {data.item.url}
                </span>
                <ExternalLink className="h-4 w-4 shrink-0 text-zinc-400" />
              </a>
            )}

            {data.item.kind === 'code' && data.item.content && (
              <pre className="overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100 dark:border-zinc-800">
                <code>{data.item.content}</code>
              </pre>
            )}

            {(data.item.kind === 'markdown' || data.item.kind === 'text') &&
              data.item.content && (
                <div
                  className="prose-sm max-w-none text-zinc-800 dark:text-zinc-200"
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdownToHtml(data.item.content),
                  }}
                />
              )}
          </div>
        )}
      </main>
    </div>
  );
}
