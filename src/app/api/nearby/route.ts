import { EventEmitter } from 'node:events';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface PeerEntry {
  id: string;
  name: string;
  device: string;
  room: string;
}

const globalForNearby = globalThis as unknown as {
  __trayNearbyEmitter?: EventEmitter;
  __trayNearbyPeers?: Map<string, PeerEntry>;
};

const emitter: EventEmitter =
  globalForNearby.__trayNearbyEmitter ??
  (globalForNearby.__trayNearbyEmitter = new EventEmitter());

const peers: Map<string, PeerEntry> =
  globalForNearby.__trayNearbyPeers ??
  (globalForNearby.__trayNearbyPeers = new Map());

function broadcastPeers(room: string) {
  const list = Array.from(peers.values()).filter((p) => p.room === room);
  emitter.emit(`room:${room}`, { type: 'peers', peers: list });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const room = searchParams.get('room') || 'nearby';
  const peerId = searchParams.get('peerId') || '';
  const name = searchParams.get('name') || 'Device';
  const device = searchParams.get('device') || 'Desktop';

  if (!peerId) {
    return NextResponse.json({ error: 'peerId required' }, { status: 400 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      peers.set(peerId, { id: peerId, name, device, room });
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // stream closed
        }
      };

      const onRoomEvent = (msg: { type: string; to?: string; [k: string]: unknown }) => {
        if (msg.type === 'peers') {
          send('peers', { peers: msg.peers });
        } else if (!msg.to || msg.to === peerId) {
          send('signal', msg);
        }
      };

      emitter.on(`room:${room}`, onRoomEvent);
      broadcastPeers(room);

      const heartbeat = setInterval(() => {
        send('ping', { ts: Date.now() });
      }, 20000);

      cleanup = () => {
        clearInterval(heartbeat);
        emitter.off(`room:${room}`, onRoomEvent);
        peers.delete(peerId);
        broadcastPeers(room);
      };
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const room = typeof body.room === 'string' ? body.room : 'nearby';
    emitter.emit(`room:${room}`, {
      type: 'signal',
      signalType: body.signalType,
      from: body.from,
      fromName: body.fromName,
      to: body.to,
      payload: body.payload,
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Invalid signal' }, { status: 400 });
  }
}
