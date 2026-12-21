import { useEffect, useRef } from 'preact/hooks';
import { CLIENT_ID } from './api';
import { tg } from './tg';

type Reloads = Record<string, () => unknown>;

/**
 * Live updates over a WebSocket to the shared room on the worker.
 *
 * - The server says which section changed ("ideas"), and only that list is refetched.
 * - When the app opens or comes back to the foreground, every list is refetched
 *   (see useCollection), so nothing missed while away stays stale.
 * - A dropped connection is retried with growing pauses (1 s up to 30 s), and only
 *   while the app is on screen.
 */
export function useLive(reloads: Reloads) {
  const latest = useRef(reloads);
  latest.current = reloads;

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    let attempt = 0;
    let stopped = false;

    function connect() {
      if (stopped || socket || document.visibilityState !== 'visible') return;
      const url = new URL('/api/live', location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('client', CLIENT_ID);
      // initData travels as a subprotocol: browsers can't add headers to a WebSocket.
      const protocols = tg.initData ? ['kompot', toBase64Url(tg.initData)] : ['kompot'];
      const ws = new WebSocket(url, protocols);
      socket = ws;

      ws.onopen = () => {
        attempt = 0;
        // Keeps mobile networks and proxies from dropping an idle connection.
        ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), 25_000);
      };
      ws.onmessage = (event) => {
        if (event.data === 'pong') return;
        try {
          const message = JSON.parse(String(event.data)) as { type: string; section: string };
          if (message.type === 'changed') void latest.current[message.section]?.();
        } catch {
          // Ignore anything we don't understand.
        }
      };
      ws.onclose = () => {
        clearInterval(ping);
        if (socket === ws) socket = null;
        if (stopped) return;
        const delay = Math.min(30_000, 1000 * 2 ** attempt++);
        retry = setTimeout(connect, delay);
      };
    }

    function onVisibility() {
      if (document.visibilityState === 'visible') {
        clearTimeout(retry);
        attempt = 0;
        connect();
      }
    }

    connect();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(ping);
      socket?.close();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
