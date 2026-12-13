import { isSupabaseConfigured } from '@/lib/env';
import { localEventsEmitter } from '@/lib/store/local-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (isSupabaseConfigured()) {
    return new Response('Realtime handled by Supabase', { status: 204 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // stream closed
        }
      };

      send('connected', { mode: 'local' });

      const onChange = (payload: unknown) => {
        send('change', payload);
      };

      localEventsEmitter.on('change', onChange);
      const heartbeat = setInterval(() => {
        send('ping', { ts: Date.now() });
      }, 25000);

      cleanup = () => {
        clearInterval(heartbeat);
        localEventsEmitter.off('change', onChange);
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
