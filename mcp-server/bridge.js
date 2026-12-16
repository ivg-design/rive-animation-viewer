import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';

import { COMMAND_TIMEOUT_MS, WS_PORT } from './config.js';

const PACKAGED_APP_ORIGINS = new Set([
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
]);
const DEV_APP_ORIGINS = new Set([
  'http://localhost:1420',
  'http://localhost:1421',
  'http://127.0.0.1:1420',
  'http://127.0.0.1:1421',
]);
const ISOLATED_DEV_PORT = 9278;
const APP_HELLO_TIMEOUT_MS = 2000;
const APP_PRIORITY = { dev: 0, legacy: 1, desktop: 2 };

let activePeer = null;
const pendingRequests = new Map();

const wss = new WebSocketServer({
  port: WS_PORT,
  host: '127.0.0.1',
  verifyClient({ req }) {
    const { host = [], origin = [] } = req.headersDistinct;
    const port = req.socket.localPort;
    return host.length === 1
      && (host[0] === `127.0.0.1:${port}` || host[0] === `localhost:${port}`)
      && origin.length === 1
      && (PACKAGED_APP_ORIGINS.has(origin[0])
        || (port === ISOLATED_DEV_PORT && DEV_APP_ORIGINS.has(origin[0])));
  },
});

wss.on('listening', () => {
  process.stderr.write(`[rav-mcp] WebSocket bridge listening on ws://127.0.0.1:${wss.address().port}\n`);
});

function rejectPendingRequests(reason) {
  for (const pending of pendingRequests.values()) {
    clearTimeout(pending.timer);
    pending.reject(new Error(reason));
  }
  pendingRequests.clear();
}

function parseMessage(raw) {
  try {
    return JSON.parse(raw.toString());
  } catch {
    process.stderr.write('[rav-mcp] Received invalid JSON from RAV\n');
    return null;
  }
}

function getAppPriority(hello, packaged) {
  if (hello?.bridgeHello !== 'rav-app') return null;
  if (packaged) {
    if (hello.appKind === 'desktop') return APP_PRIORITY.desktop;
    if (hello.appKind === undefined) return APP_PRIORITY.legacy;
  } else if (hello.appKind === 'browser' || hello.appKind === 'desktop') {
    return APP_PRIORITY.dev;
  }
  return null;
}

wss.on('connection', (ws, req) => {
  // Vite can also host a Tauri dev window that declares itself desktop.
  const packaged = PACKAGED_APP_ORIGINS.has(req.headers.origin);
  const helloTimer = setTimeout(() => ws.terminate(), APP_HELLO_TIMEOUT_MS);

  ws.once('message', (raw, isBinary) => {
    clearTimeout(helloTimer);
    const hello = isBinary ? null : parseMessage(raw);
    const priority = getAppPriority(hello, packaged);
    if (priority === null) {
      ws.close(1008, 'Expected RAV app handshake');
      return;
    }

    if (activePeer?.socket.readyState === ws.OPEN && activePeer.priority > priority) {
      ws.close(1008, 'Preferred RAV already connected');
      return;
    }

    const previousPeer = activePeer;
    activePeer = { socket: ws, priority, connectedAt: new Date().toISOString() };
    if (previousPeer) {
      rejectPendingRequests('RAV connection replaced');
      previousPeer.socket.close(1000, 'Replaced by new connection');
    }
    process.stderr.write('[rav-mcp] RAV connected\n');

    ws.on('message', (rawResponse) => {
      if (ws !== activePeer?.socket) return;
      const msg = parseMessage(rawResponse);
      const pending = pendingRequests.get(msg?.id);
      if (!pending) return;

      pendingRequests.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.error) {
        pending.reject(new Error(msg.error));
        return;
      }
      pending.resolve(msg.result);
    });
  });

  ws.on('close', () => {
    clearTimeout(helloTimer);
    if (ws !== activePeer?.socket) return;
    activePeer = null;
    process.stderr.write('[rav-mcp] RAV disconnected\n');
    rejectPendingRequests('RAV disconnected');
  });

  ws.on('error', (err) => {
    process.stderr.write(`[rav-mcp] WebSocket error: ${err.message}\n`);
  });
});

export function getBridgeStatus() {
  return {
    ravConnectedAt: activePeer?.connectedAt ?? null,
    ready: Boolean(activePeer && activePeer.socket.readyState === activePeer.socket.OPEN),
  };
}

export function sendCommand(command, params = {}, timeoutMs = COMMAND_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const socket = activePeer?.socket;
    if (!socket || socket.readyState !== socket.OPEN) {
      reject(new Error(
        'RAV is not connected. Make sure the Rive Animation Viewer is running ' +
        `and has connected to ws://127.0.0.1:${WS_PORT}. ` +
        'Check the browser console for connection status.'
      ));
      return;
    }

    const id = randomUUID();
    const payload = JSON.stringify({ id, command, params });
    const timer = setTimeout(() => {
      pendingRequests.delete(id);
      reject(new Error(`Command "${command}" timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    pendingRequests.set(id, { resolve, reject, timer });
    socket.send(payload, (error) => {
      if (!error || !pendingRequests.delete(id)) return;
      clearTimeout(timer);
      reject(error);
    });
  });
}
