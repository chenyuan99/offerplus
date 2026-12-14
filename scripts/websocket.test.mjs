import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import WebSocket, { WebSocketServer } from 'ws';

test('the root WebSocket client connects and exchanges a message on loopback', { timeout: 10000 }, async t => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  t.after(() => {
    for (const socket of server.clients) socket.terminate();
    server.close();
  });
  await once(server, 'listening');
  server.once('connection', socket => {
    socket.once('message', data => socket.send(data));
  });

  const client = new WebSocket('ws://127.0.0.1:' + server.address().port);
  t.after(() => client.terminate());
  await once(client, 'open');
  const echo = once(client, 'message');
  client.send('offerplus-smoke');
  const [message] = await echo;
  assert.equal(message.toString(), 'offerplus-smoke');
});
