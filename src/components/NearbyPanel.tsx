'use client';

import { Check, Laptop, Paperclip, Radio, Send, Smartphone } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatBytes } from '@/lib/detect';
import {
  getOrCreateDeviceIdentity,
  type IncomingNearbyOffer,
  type NearbyPeer,
} from '@/lib/nearby';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { TrayItem } from '@/lib/types';

export function NearbyPanel({
  active,
  preloadedItem,
  onReceiveText,
  onReceiveFile,
  onToast,
}: {
  active: boolean;
  preloadedItem: { item: TrayItem; fileUrl: string | null } | null;
  onReceiveText: (content: string) => Promise<void>;
  onReceiveFile: (file: File) => Promise<void>;
  onToast: (text: string) => void;
}) {
  const [identity, setIdentity] = useState<NearbyPeer>({
    id: '',
    name: 'Device',
    device: 'Desktop',
  });
  const [room, setRoom] = useState('nearby');
  const [peers, setPeers] = useState<NearbyPeer[]>([]);
  const [incoming, setIncoming] = useState<IncomingNearbyOffer | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [quickText, setQuickText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const incomingRef = useRef<IncomingNearbyOffer | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingSendRef = useRef<{
    to: string;
    file?: File;
    text?: string;
  } | null>(null);
  const sbChannelRef = useRef<ReturnType<ReturnType<typeof createSupabaseBrowserClient>['channel']> | null>(null);

  useEffect(() => {
    setIdentity(getOrCreateDeviceIdentity());
  }, []);

  useEffect(() => {
    incomingRef.current = incoming;
  }, [incoming]);

  const useSupabase = Boolean(
    typeof window !== 'undefined' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  const sendSignal = useCallback(
    async (to: string, signalType: string, payload: unknown) => {
      const msg = {
        from: identity.id,
        fromName: identity.name,
        to,
        signalType,
        payload,
      };
      if (useSupabase && sbChannelRef.current) {
        await sbChannelRef.current.send({
          type: 'broadcast',
          event: 'signal',
          payload: msg,
        });
        return;
      }
      await fetch('/api/nearby', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room: room.trim() || 'nearby',
          ...msg,
        }),
      });
    },
    [useSupabase, room, identity.id, identity.name]
  );

  const handleSignal = useCallback(
    async (msg: {
      signalType: string;
      from: string;
      fromName?: string;
      to?: string;
      payload?: Record<string, unknown>;
    }) => {
      if (msg.to && msg.to !== identity.id) return;
      if (msg.from === identity.id) return;
      const { signalType, from, fromName, payload } = msg;

      if (signalType === 'offer-meta') {
        const offer: IncomingNearbyOffer = {
          fromId: from,
          fromName: fromName || 'Nearby Device',
          kind: (payload?.kind as 'text' | 'file') || 'text',
          title: (payload?.title as string | null) ?? null,
          fileName: (payload?.fileName as string | null) ?? null,
          fileSize: (payload?.fileSize as number | null) ?? null,
          mimeType: (payload?.mimeType as string | null) ?? null,
        };
        setIncoming(offer);
      } else if (signalType === 'decline') {
        setStatusText(`${fromName || 'Recipient'} declined`);
        pendingSendRef.current = null;
      } else if (signalType === 'accept') {
        const pending = pendingSendRef.current;
        if (!pending || pending.to !== from) return;
        if (pending.text !== undefined) {
          await sendSignal(from, 'text-relay', { text: pending.text });
          setStatusText('Sent!');
          onToast('Sent to Nearby device');
          pendingSendRef.current = null;
          return;
        }
        if (pending.file) {
          setStatusText(`Sending ${pending.file.name}...`);
          const pc = new RTCPeerConnection({
            iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
          });
          pcRef.current = pc;
          const dc = pc.createDataChannel('tray-file');
          dc.binaryType = 'arraybuffer';
          dc.onopen = async () => {
            const buf = await pending.file!.arrayBuffer();
            const chunkSize = 16384;
            for (let offset = 0; offset < buf.byteLength; offset += chunkSize) {
              while (dc.bufferedAmount > 262144) {
                await new Promise((r) => setTimeout(r, 20));
              }
              dc.send(buf.slice(offset, offset + chunkSize));
              setProgress(
                Math.min(100, Math.round(((offset + chunkSize) / buf.byteLength) * 100))
              );
            }
            dc.send(JSON.stringify({ __trayDone: true }));
            setStatusText('Sent!');
            setProgress(null);
            onToast(`Sent ${pending.file!.name}`);
            pendingSendRef.current = null;
          };
          pc.onicecandidate = (ev) => {
            if (ev.candidate) sendSignal(from, 'ice', ev.candidate);
          };
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendSignal(from, 'rtc-offer', offer);
        }
      } else if (signalType === 'text-relay') {
        const text = payload?.text as string | undefined;
        if (text) {
          await onReceiveText(text);
          onToast(`Received note from ${fromName || 'Nearby'}`);
          setIncoming(null);
          setStatusText(null);
        }
      } else if (signalType === 'rtc-offer') {
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        });
        pcRef.current = pc;
        pc.onicecandidate = (ev) => {
          if (ev.candidate) sendSignal(from, 'ice', ev.candidate);
        };
        pc.ondatachannel = (ev) => {
          const dc = ev.channel;
          dc.binaryType = 'arraybuffer';
          const chunks: ArrayBuffer[] = [];
          dc.onmessage = async (m) => {
            if (typeof m.data === 'string') {
              try {
                const parsed = JSON.parse(m.data);
                const cur = incomingRef.current;
                if (parsed.__trayDone && cur) {
                  const blob = new Blob(chunks, {
                    type: cur.mimeType || 'application/octet-stream',
                  });
                  const file = new File([blob], cur.fileName || 'nearby-file', {
                    type: cur.mimeType || 'application/octet-stream',
                  });
                  await onReceiveFile(file);
                  onToast(`Received ${file.name}`);
                  setIncoming(null);
                  setProgress(null);
                  setStatusText(null);
                  pc.close();
                }
              } catch {
                // ignore
              }
            } else {
              chunks.push(m.data);
            }
          };
        };
        await pc.setRemoteDescription(payload as unknown as RTCSessionDescriptionInit);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal(from, 'rtc-answer', answer);
      } else if (signalType === 'rtc-answer') {
        await pcRef.current?.setRemoteDescription(
          payload as unknown as RTCSessionDescriptionInit
        );
      } else if (signalType === 'ice') {
        await pcRef.current
          ?.addIceCandidate(payload as unknown as RTCIceCandidateInit)
          .catch(() => {});
      }
    },
    [identity.id, sendSignal, onReceiveText, onReceiveFile, onToast]
  );

  useEffect(() => {
    if (!active || !identity.id) return;
    const cleanRoom = room.trim() || 'nearby';

    if (useSupabase) {
      const supabase = createSupabaseBrowserClient();
      const channel = supabase.channel(`tray-nearby:${cleanRoom}`, {
        config: { presence: { key: identity.id } },
      });
      sbChannelRef.current = channel;

      channel
        .on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState<NearbyPeer>();
          const list: NearbyPeer[] = [];
          for (const key of Object.keys(state)) {
            if (key === identity.id) continue;
            const first = state[key]?.[0];
            if (first) list.push(first);
          }
          setPeers(list);
        })
        .on('broadcast', { event: 'signal' }, ({ payload }) => {
          if (payload) handleSignal(payload);
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.track({
              id: identity.id,
              name: identity.name,
              device: identity.device,
            });
          }
        });

      return () => {
        sbChannelRef.current = null;
        supabase.removeChannel(channel);
        pcRef.current?.close();
      };
    }

    const url = `/api/nearby?room=${encodeURIComponent(cleanRoom)}&peerId=${encodeURIComponent(
      identity.id
    )}&name=${encodeURIComponent(identity.name)}&device=${encodeURIComponent(
      identity.device
    )}`;
    const es = new EventSource(url);

    es.addEventListener('peers', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        setPeers((data.peers as NearbyPeer[]).filter((p) => p.id !== identity.id));
      } catch {
        // ignore
      }
    });

    es.addEventListener('signal', (e) => {
      try {
        handleSignal(JSON.parse((e as MessageEvent).data));
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
      pcRef.current?.close();
    };
  }, [active, useSupabase, room, identity.id, identity.name, identity.device, handleSignal]);

  const handleSendToPeer = async (peer: NearbyPeer) => {
    setStatusText(`Waiting for ${peer.name} to accept...`);
    if (preloadedItem) {
      const { item, fileUrl } = preloadedItem;
      if (fileUrl && (item.kind === 'image' || item.kind === 'pdf' || item.kind === 'file')) {
        const res = await fetch(fileUrl);
        const blob = await res.blob();
        const file = new File([blob], item.fileName || 'tray-file', {
          type: item.mimeType || 'application/octet-stream',
        });
        pendingSendRef.current = { to: peer.id, file };
        await sendSignal(peer.id, 'offer-meta', {
          kind: 'file',
          title: item.title,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type,
        });
        return;
      }
      const text = item.url || item.content || item.title || '';
      pendingSendRef.current = { to: peer.id, text };
      await sendSignal(peer.id, 'offer-meta', {
        kind: 'text',
        title: item.title || text.slice(0, 60),
        fileName: null,
        fileSize: null,
        mimeType: null,
      });
      return;
    }

    if (selectedFile) {
      pendingSendRef.current = { to: peer.id, file: selectedFile };
      await sendSignal(peer.id, 'offer-meta', {
        kind: 'file',
        title: selectedFile.name,
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        mimeType: selectedFile.type,
      });
      return;
    }

    if (quickText.trim()) {
      pendingSendRef.current = { to: peer.id, text: quickText };
      await sendSignal(peer.id, 'offer-meta', {
        kind: 'text',
        title: quickText.slice(0, 60),
        fileName: null,
        fileSize: null,
        mimeType: null,
      });
      return;
    }

    setStatusText('Enter a note or pick a file below first');
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-2.5">
          <span className="text-[11px] text-[var(--tray-muted)]">This device</span>
          <p className="mt-0.5 truncate font-medium text-[var(--tray-ink)]">{identity.name}</p>
        </div>
        <div className="rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-2.5">
          <span className="text-[11px] text-[var(--tray-muted)]">Room / Pair code</span>
          <input
            type="text"
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            placeholder="nearby"
            className="mt-0.5 w-full bg-transparent font-mono font-medium text-[var(--tray-ink)] focus:outline-none"
          />
        </div>
      </div>

      {incoming && (
        <div className="rounded-xl border border-[var(--tray-accent)] bg-[var(--tray-bg)] p-3.5 text-xs">
          <p className="font-medium text-[var(--tray-ink)]">
            {incoming.fromName} wants to send{' '}
            {incoming.fileName || incoming.title || 'an item'}
            {incoming.fileSize ? ` (${formatBytes(incoming.fileSize)})` : ''}
          </p>
          <div className="mt-2.5 flex justify-end gap-2">
            <button
              type="button"
              onClick={async () => {
                await sendSignal(incoming.fromId, 'decline', {});
                setIncoming(null);
              }}
              className="rounded-lg border border-[var(--tray-border)] px-3 py-1 text-[var(--tray-muted)] hover:text-[var(--tray-ink)]"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={async () => {
                await sendSignal(incoming.fromId, 'accept', {});
                setStatusText('Receiving...');
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--tray-accent)] px-3 py-1 font-medium text-[var(--tray-accent-fg)]"
            >
              <Check className="h-3.5 w-3.5" />
              Accept
            </button>
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[var(--tray-muted)]">
          <Radio className="h-3.5 w-3.5 animate-pulse text-[var(--tray-accent)]" />
          Nearby devices ({peers.length})
        </p>
        {peers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--tray-border)] bg-[var(--tray-bg)] p-4 text-center text-xs text-[var(--tray-muted)]">
            Open Tray → Nearby on another tab or device with the same room/pair code to drop
            files &amp; notes directly.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {peers.map((peer) => (
              <button
                key={peer.id}
                type="button"
                onClick={() => handleSendToPeer(peer)}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs font-medium text-[var(--tray-ink)] transition hover:border-[var(--tray-accent)]"
              >
                {peer.device === 'iPhone' || peer.device === 'Android' ? (
                  <Smartphone className="h-4 w-4 text-[var(--tray-accent)]" />
                ) : (
                  <Laptop className="h-4 w-4 text-[var(--tray-accent)]" />
                )}
                <span>{peer.name}</span>
                <Send className="h-3 w-3 text-[var(--tray-muted)]" />
              </button>
            ))}
          </div>
        )}
      </div>

      {!preloadedItem ? (
        <div className="space-y-2 rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] p-3 text-xs">
          <textarea
            rows={2}
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder="Type a quick note to send, or pick a file..."
            className="w-full resize-none bg-transparent text-[var(--tray-ink)] placeholder:text-[var(--tray-muted)] focus:outline-none"
          />
          <div className="flex items-center justify-between">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--tray-muted)] hover:text-[var(--tray-ink)]">
              <Paperclip className="h-3.5 w-3.5" />
              {selectedFile ? selectedFile.name : 'Choose file'}
              <input
                type="file"
                className="hidden"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              />
            </label>
            {selectedFile && (
              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                className="text-[11px] text-[var(--tray-muted)] hover:underline"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--tray-border)] bg-[var(--tray-bg)] px-3 py-2 text-xs text-[var(--tray-ink)]">
          Ready to send:{' '}
          <strong>
            {preloadedItem.item.fileName ||
              preloadedItem.item.title ||
              preloadedItem.item.content?.slice(0, 40)}
          </strong>
        </div>
      )}

      {(statusText || progress !== null) && (
        <div className="text-center font-mono text-[11px] text-[var(--tray-muted)]">
          {statusText}
          {progress !== null ? ` (${progress}%)` : ''}
        </div>
      )}
    </div>
  );
}
