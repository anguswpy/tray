'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import {
  clearCustomDeviceName,
  getOrCreateDeviceIdentity,
  setCustomDeviceName,
  type IncomingNearbyOffer,
  type NearbyPeer,
} from '@/lib/nearby';
import type { TrayItem } from '@/lib/types';

export interface ActiveNearbyOffer extends IncomingNearbyOffer {
  transferId: string;
}

interface UseNearbyOptions {
  onReceiveText: (title: string | null, text: string) => Promise<void> | void;
  onReceiveFile: (file: File) => Promise<void> | void;
  onToast: (msg: string) => void;
}

interface PendingSend {
  transferId: string;
  targetId: string;
  fileBytes?: Uint8Array;
  fileName?: string;
  mimeType?: string;
  resolve?: () => void;
  reject?: (err: Error) => void;
}

interface ChunkAccumulator {
  fileName: string;
  mimeType: string;
  chunks: string[];
  received: number;
  total: number;
}

function isSupabaseConfigured() {
  return Boolean(
    typeof window !== 'undefined' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

const CHUNK_SIZE = 24_000; // ~32KB base64 per broadcast message

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function useNearby({ onReceiveText, onReceiveFile, onToast }: UseNearbyOptions) {
  const [identity, setIdentity] = useState<NearbyPeer | null>(null);
  const [peers, setPeers] = useState<NearbyPeer[]>([]);
  const [connected, setConnected] = useState(false);
  const [incomingOffer, setIncomingOffer] = useState<ActiveNearbyOffer | null>(null);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [transferProgress, setTransferProgress] = useState<number | null>(null);
  const [transferState, setTransferState] = useState<{
    direction: 'send' | 'receive';
    fileName: string;
    percent: number;
    currentIndex: number;
    totalFiles: number;
  } | null>(null);

  const channelRef = useRef<ReturnType<ReturnType<typeof createSupabaseBrowserClient>['channel']> | null>(null);
  const identityRef = useRef<NearbyPeer | null>(null);
  const pendingSendsRef = useRef<Map<string, PendingSend>>(new Map());
  const incomingChunksRef = useRef<Map<string, ChunkAccumulator>>(new Map());
  const onReceiveTextRef = useRef(onReceiveText);
  const onReceiveFileRef = useRef(onReceiveFile);
  const onToastRef = useRef(onToast);

  useEffect(() => {
    onReceiveTextRef.current = onReceiveText;
    onReceiveFileRef.current = onReceiveFile;
    onToastRef.current = onToast;
  }, [onReceiveText, onReceiveFile, onToast]);

  const sendSignal = useCallback(
    async (event: string, payload: Record<string, unknown>) => {
      if (isSupabaseConfigured() && channelRef.current) {
        await channelRef.current.send({
          type: 'broadcast',
          event,
          payload,
        });
      } else {
        await fetch('/api/nearby', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            room: 'nearby',
            signalType: event,
            from: identityRef.current?.id,
            to: payload.targetId,
            payload,
          }),
        });
      }
    },
    []
  );

  const handleSignal = useCallback(
    async (me: NearbyPeer, event: string, payload: Record<string, unknown>) => {
      const targetId = payload.targetId as string | undefined;
      if (targetId && targetId !== me.id) return;

      if (event === 'offer') {
        const offer: ActiveNearbyOffer = {
          transferId: String(payload.transferId),
          fromId: String(payload.fromId),
          fromName: String(payload.fromName || 'Nearby device'),
          kind: payload.kind === 'file' ? 'file' : 'text',
          title: (payload.title as string | null) ?? null,
          fileName: (payload.fileName as string | null) ?? null,
          fileSize: typeof payload.fileSize === 'number' ? payload.fileSize : null,
          mimeType: (payload.mimeType as string | null) ?? null,
          textContent: payload.textContent as string | undefined,
        };
        setIncomingOffer(offer);
        return;
      }

      if (event === 'decline') {
        const tid = String(payload.transferId);
        const pending = pendingSendsRef.current.get(tid);
        if (pending) {
          pendingSendsRef.current.delete(tid);
          setSendingTo(null);
          setTransferProgress(null);
          onToastRef.current('Transfer declined');
          pending.resolve?.();
        }
        return;
      }

      if (event === 'accept') {
        const tid = String(payload.transferId);
        const pending = pendingSendsRef.current.get(tid);
        if (!pending) return;

        if (!pending.fileBytes) {
          pendingSendsRef.current.delete(tid);
          setSendingTo(null);
          setTransferProgress(null);
          onToastRef.current('Sent to nearby device');
          pending.resolve?.();
          return;
        }

        const bytes = pending.fileBytes;
        const totalChunks = Math.max(1, Math.ceil(bytes.length / CHUNK_SIZE));
        for (let i = 0; i < totalChunks; i++) {
          const slice = bytes.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          await sendSignal('file-chunk', {
            transferId: tid,
            targetId: pending.targetId,
            index: i,
            total: totalChunks,
            data: uint8ToBase64(slice),
            fileName: pending.fileName,
            mimeType: pending.mimeType,
          });
          const pct = Math.round(((i + 1) / totalChunks) * 100);
          setTransferProgress(pct);
          setTransferState((prev) => ({
            direction: 'send',
            fileName: pending.fileName || 'file',
            percent: pct,
            currentIndex: prev?.currentIndex ?? 1,
            totalFiles: prev?.totalFiles ?? 1,
          }));
        }
        await sendSignal('file-done', {
          transferId: tid,
          targetId: pending.targetId,
        });
        pendingSendsRef.current.delete(tid);
        setSendingTo(null);
        setTransferProgress(null);
        setTransferState(null);
        onToastRef.current(`Sent ${pending.fileName || 'file'}`);
        pending.resolve?.();
        return;
      }

      if (event === 'file-chunk') {
        const tid = String(payload.transferId);
        const index = Number(payload.index);
        const total = Number(payload.total);
        const data = String(payload.data || '');
        let acc = incomingChunksRef.current.get(tid);
        if (!acc) {
          acc = {
            fileName: String(payload.fileName || 'nearby-file'),
            mimeType: String(payload.mimeType || 'application/octet-stream'),
            chunks: new Array(total).fill(''),
            received: 0,
            total,
          };
          incomingChunksRef.current.set(tid, acc);
        }
        if (!acc.chunks[index]) {
          acc.chunks[index] = data;
          acc.received += 1;
        }
        const pct = Math.round((acc.received / acc.total) * 100);
        setTransferProgress(pct);
        setTransferState({
          direction: 'receive',
          fileName: acc.fileName,
          percent: pct,
          currentIndex: 1,
          totalFiles: 1,
        });
        return;
      }

      if (event === 'file-done') {
        const tid = String(payload.transferId);
        const acc = incomingChunksRef.current.get(tid);
        incomingChunksRef.current.delete(tid);
        setTransferProgress(null);
        setTransferState(null);
        if (!acc) return;

        const parts = acc.chunks.map((c) => base64ToUint8(c));
        const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
        const merged = new Uint8Array(totalLen);
        let offset = 0;
        for (const p of parts) {
          merged.set(p, offset);
          offset += p.length;
        }
        const file = new File([merged], acc.fileName, { type: acc.mimeType });
        await onReceiveFileRef.current(file);
        onToastRef.current(`Received ${acc.fileName}`);
      }
    },
    [sendSignal]
  );

  useEffect(() => {
    const me = getOrCreateDeviceIdentity();
    setIdentity(me);
    identityRef.current = me;

    if (isSupabaseConfigured()) {
      const supabase = createSupabaseBrowserClient();
      const channel = supabase.channel('tray-nearby-room', {
        config: { presence: { key: me.id } },
      });
      channelRef.current = channel;

      const syncPeers = () => {
        const state = channel.presenceState<NearbyPeer>();
        const list: NearbyPeer[] = [];
        for (const key of Object.keys(state)) {
          if (key === me.id) continue;
          const entries = state[key];
          if (entries && entries.length > 0) {
            list.push({
              id: entries[0].id || key,
              name: entries[0].name || 'Device',
              device: entries[0].device || 'Browser',
            });
          }
        }
        setPeers(list);
      };

      channel
        .on('presence', { event: 'sync' }, syncPeers)
        .on('presence', { event: 'join' }, syncPeers)
        .on('presence', { event: 'leave' }, syncPeers)
        .on('broadcast', { event: 'offer' }, ({ payload }) =>
          handleSignal(me, 'offer', payload as Record<string, unknown>)
        )
        .on('broadcast', { event: 'accept' }, ({ payload }) =>
          handleSignal(me, 'accept', payload as Record<string, unknown>)
        )
        .on('broadcast', { event: 'decline' }, ({ payload }) =>
          handleSignal(me, 'decline', payload as Record<string, unknown>)
        )
        .on('broadcast', { event: 'file-chunk' }, ({ payload }) =>
          handleSignal(me, 'file-chunk', payload as Record<string, unknown>)
        )
        .on('broadcast', { event: 'file-done' }, ({ payload }) =>
          handleSignal(me, 'file-done', payload as Record<string, unknown>)
        )
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            setConnected(true);
            await channel.track(me);
            fetch('/api/device-info')
              .then((r) => (r.ok ? r.json() : null))
              .then(async (data: { ip?: string | null } | null) => {
                if (data?.ip) {
                  const updated = getOrCreateDeviceIdentity(data.ip);
                  if (updated.name !== me.name) {
                    setIdentity(updated);
                    identityRef.current = updated;
                    await channel.track(updated);
                  }
                }
              })
              .catch(() => {});
          }
        });

      return () => {
        setConnected(false);
        supabase.removeChannel(channel);
        channelRef.current = null;
      };
    }

    // Local Mode SSE fallback
    const params = new URLSearchParams({
      room: 'nearby',
      peerId: me.id,
      name: me.name,
      device: me.device,
    });
    const es = new EventSource(`/api/nearby?${params.toString()}`);
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener('peers', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { peers?: NearbyPeer[] };
        if (Array.isArray(data.peers)) {
          setPeers(data.peers.filter((p) => p.id !== me.id));
        }
      } catch {
        // ignore malformed SSE frame
      }
    });
    es.addEventListener('signal', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          signalType?: string;
          payload?: Record<string, unknown>;
        };
        if (typeof data.signalType === 'string' && data.payload) {
          handleSignal(me, data.signalType, data.payload);
        }
      } catch {
        // ignore malformed SSE frame
      }
    });

    return () => {
      setConnected(false);
      es.close();
    };
  }, [handleSignal]);

  const sendToPeer = useCallback(
    async (
      peerId: string,
      payload: {
        item?: TrayItem;
        fileUrl?: string | null;
        file?: File | null;
        text?: string;
        title?: string;
      }
    ) => {
      if (!identity) return;
      const transferId = crypto.randomUUID();
      setSendingTo(peerId);
      setTransferProgress(null);

      let fileBytes: Uint8Array | undefined;
      let fileName: string | undefined;
      let mimeType: string | undefined;

      if (payload.file) {
        fileBytes = new Uint8Array(await payload.file.arrayBuffer());
        fileName = payload.file.name;
        mimeType = payload.file.type || 'application/octet-stream';
      } else if (
        payload.item &&
        (payload.item.kind === 'image' ||
          payload.item.kind === 'pdf' ||
          payload.item.kind === 'file') &&
        payload.fileUrl
      ) {
        const res = await fetch(payload.fileUrl);
        fileBytes = new Uint8Array(await res.arrayBuffer());
        fileName = payload.item.fileName || payload.item.title || 'tray-file';
        mimeType = payload.item.mimeType || 'application/octet-stream';
      }

      const isFile = Boolean(fileBytes);
      const textContent = isFile
        ? undefined
        : payload.text ?? payload.item?.content ?? payload.item?.url ?? '';
      const title =
        payload.title ?? payload.item?.title ?? (isFile ? fileName || 'File' : 'Note');

      await new Promise<void>((resolve, reject) => {
        pendingSendsRef.current.set(transferId, {
          transferId,
          targetId: peerId,
          fileBytes,
          fileName,
          mimeType,
          resolve,
          reject,
        });

        sendSignal('offer', {
          transferId,
          targetId: peerId,
          fromId: identity.id,
          fromName: identity.name,
          kind: isFile ? 'file' : 'text',
          title,
          fileName: fileName ?? null,
          fileSize: fileBytes ? fileBytes.length : null,
          mimeType: mimeType ?? null,
          textContent,
        }).catch((err) => {
          pendingSendsRef.current.delete(transferId);
          setSendingTo(null);
          reject(err instanceof Error ? err : new Error('Failed to send offer'));
        });
      });
    },
    [identity, sendSignal]
  );

  const acceptIncoming = useCallback(async () => {
    if (!incomingOffer || !identity) return;
    const offer = incomingOffer;
    setIncomingOffer(null);
    await sendSignal('accept', {
      transferId: offer.transferId,
      targetId: offer.fromId,
      fromId: identity.id,
    });
    if (offer.kind === 'text') {
      await onReceiveTextRef.current(offer.title, offer.textContent || '');
      onToastRef.current(`Received "${offer.title || 'Note'}"`);
    }
  }, [incomingOffer, identity, sendSignal]);

  const declineIncoming = useCallback(async () => {
    if (!incomingOffer || !identity) return;
    const offer = incomingOffer;
    setIncomingOffer(null);
    await sendSignal('decline', {
      transferId: offer.transferId,
      targetId: offer.fromId,
      fromId: identity.id,
    });
  }, [incomingOffer, identity, sendSignal]);

  const renameDevice = useCallback(
    async (newName: string) => {
      const trimmed = newName.trim();
      if (trimmed) {
        setCustomDeviceName(trimmed);
      } else {
        clearCustomDeviceName();
      }
      const updated = getOrCreateDeviceIdentity();
      setIdentity(updated);
      identityRef.current = updated;
      if (isSupabaseConfigured() && channelRef.current) {
        await channelRef.current.track(updated);
      }
    },
    []
  );

  const sendFilesToPeer = useCallback(
    async (peerId: string, files: File[]) => {
      for (let i = 0; i < files.length; i++) {
        setTransferState({
          direction: 'send',
          fileName: files[i].name,
          percent: 0,
          currentIndex: i + 1,
          totalFiles: files.length,
        });
        await sendToPeer(peerId, { file: files[i] });
      }
      setTransferState(null);
    },
    [sendToPeer]
  );

  return {
    identity,
    peers,
    connected,
    incomingOffer,
    sendingTo,
    transferProgress,
    transferState,
    sendToPeer,
    sendFilesToPeer,
    acceptIncoming,
    declineIncoming,
    renameDevice,
  };
}
