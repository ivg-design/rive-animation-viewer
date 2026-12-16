import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import WebSocket from 'ws';

const desktopOrigin = 'tauri://localhost';
const desktopHello = { bridgeHello: 'rav-app', appKind: 'desktop' };
const serverDir = new URL('../', import.meta.url);

async function startBridge(t, port = 0) {
  const child = spawn(process.execPath, ['--input-type=module', '--eval', `
    import { getBridgeStatus, sendCommand } from './bridge.js';
    process.on('message', async ({ command }) => {
      if (!command) {
        process.send(getBridgeStatus());
        return;
      }
      try {
        process.send({ result: await sendCommand(command, {}, 1000) });
      } catch (error) {
        process.send({ error: error.message });
      }
    });
  `], {
    cwd: serverDir,
    env: { ...process.env, RAV_MCP_PORT: String(port) },
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  const exited = once(child, 'close');
  t.after(async () => {
    child.kill();
    await exited;
  });

  const stderr = createInterface({ input: child.stderr });
  let logs = '';
  let url;
  for await (const line of stderr) {
    logs += line + '\n';
    const match = line.match(/listening on (ws:\/\/127\.0\.0\.1:\d+)/);
    if (!match) continue;
    url = match[1];
    break;
  }
  assert.ok(url, logs);

  return {
    url,
    async request(command) {
      const response = once(child, 'message');
      child.send({ command });
      return (await response)[0];
    },
  };
}

async function connectApp(t, url, origin = desktopOrigin, host) {
  const socket = new WebSocket(url, { origin, headers: host ? { Host: host } : {} });
  t.after(() => socket.terminate());
  await once(socket, 'open');
  return socket;
}

async function sendHello(socket, hello = desktopHello) {
  // A pong confirms the server processed the hello sent on the same socket.
  const pong = once(socket, 'pong');
  socket.send(JSON.stringify(hello));
  socket.ping();
  await pong;
}

async function roundTrip(bridge, socket, value) {
  const command = bridge.request('rav_status');
  const [raw] = await once(socket, 'message');
  const received = JSON.parse(raw);
  assert.equal(received.command, 'rav_status');
  socket.send(JSON.stringify({ id: received.id, result: value }));
  assert.deepEqual(await command, { result: value });
}

test('requires one allowed Origin and a Host for the actual loopback port', { timeout: 5000 }, async (t) => {
  const bridge = await startBridge(t);
  const port = new URL(bridge.url).port;
  for (const headers of [
    {},
    { Origin: 'null' },
    { Origin: 'https://example.test' },
    { Origin: 'https://tauri.localhost.example.test' },
    { Origin: 'https://tauri.localhost/' },
    { Origin: 'http://localhost:1420' },
    { Origin: [desktopOrigin, desktopOrigin] },
    { Origin: desktopOrigin, Host: `example.test:${port}` },
    { Origin: desktopOrigin, Host: '127.0.0.1:1' },
    { Origin: desktopOrigin, Host: 'localhost' },
    { Origin: desktopOrigin, Host: [`localhost:${port}`, `localhost:${port}`] },
  ]) {
    const socket = new WebSocket(bridge.url, { headers });
    t.after(() => socket.terminate());
    await assert.rejects(once(socket, 'open'), /Unexpected server response: (400|401)/);
  }
  assert.equal((await bridge.request()).ready, false);
});

test('admits packaged app origins only after the first valid hello', { timeout: 5000 }, async (t) => {
  const bridge = await startBridge(t);
  const port = new URL(bridge.url).port;
  const app = await connectApp(t, bridge.url, desktopOrigin, `localhost:${port}`);
  assert.equal((await bridge.request()).ready, false);
  assert.match((await bridge.request('rav_status')).error, /RAV is not connected/);
  await sendHello(app);
  await roundTrip(bridge, app, 'macOS');

  const invalid = await connectApp(t, bridge.url);
  const invalidClosed = once(invalid, 'close');
  invalid.send(JSON.stringify({ bridgeHello: 'rav-mcp-client' }));
  assert.equal((await invalidClosed)[0], 1008);
  await roundTrip(bridge, app, 'still active after invalid hello');

  const silent = await connectApp(t, bridge.url);
  await once(silent, 'close');
  await roundTrip(bridge, app, 'still active after hello timeout');

  for (const origin of ['http://tauri.localhost', 'https://tauri.localhost']) {
    const packaged = await connectApp(t, bridge.url, origin);
    await sendHello(packaged);
    await roundTrip(bridge, packaged, origin);
  }
});

test('dev peers yield to packaged desktop and a replacement clears pending requests', { timeout: 5000 }, async (t) => {
  const bridge = await startBridge(t, 9278);
  const legacy = await connectApp(t, bridge.url);
  await sendHello(legacy, { bridgeHello: 'rav-app' });
  await roundTrip(bridge, legacy, 'legacy packaged app');
  const legacyClosed = once(legacy, 'close');
  legacy.close();
  await legacyClosed;

  for (const origin of [
    'http://localhost:1420',
    'http://localhost:1421',
    'http://127.0.0.1:1420',
    'http://127.0.0.1:1421',
  ]) {
    const preview = await connectApp(t, bridge.url, origin);
    await sendHello(preview, { bridgeHello: 'rav-app', appKind: 'browser' });
    await roundTrip(bridge, preview, origin);
  }

  const desktop = await connectApp(t, bridge.url);
  await sendHello(desktop);
  const devWindow = await connectApp(t, bridge.url, 'http://localhost:1421');
  const devWindowClosed = once(devWindow, 'close');
  devWindow.send(JSON.stringify(desktopHello));
  assert.equal((await devWindowClosed)[0], 1008);

  const inFlight = bridge.request('rav_status');
  await once(desktop, 'message');
  const replacement = await connectApp(t, bridge.url);
  await sendHello(replacement);
  assert.deepEqual(await inFlight, { error: 'RAV connection replaced' });
  await roundTrip(bridge, replacement, 'replacement desktop');
});
