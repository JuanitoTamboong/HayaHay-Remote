import { WebSocketServer } from 'ws';
import os from 'node:os';

const PORT = 8787;
const wss = new WebSocketServer({ port: PORT });

/** @type {Map<string, { host?: import('ws').WebSocket, clients: Set<import('ws').WebSocket> }>} */
const rooms = new Map();

function getRoom(roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, { clients: new Set() });
  return rooms.get(roomId);
}

function sendJson(ws, obj) {
  if (ws && ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch {}
  }
}

wss.on('connection', (ws) => {
  let roomId = null;
  let role = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    // HELLO
    if (msg.type === 'hello') {
      roomId = String(msg.room || '').toUpperCase();
      role = msg.role === 'host' ? 'host' : 'client';
      if (!roomId) { ws.close(); return; }
      const room = getRoom(roomId);

      if (role === 'host') {
        room.host = ws; // always replace with latest host
        console.log(`[room ${roomId}] HOST connected (total clients: ${room.clients.size})`);
        sendJson(ws, { type: 'hello-ok', room: roomId, role });
        // Kapag may host na nag-connect at may clients na, hilingin agad ang state
        if (room.clients.size > 0) {
          setTimeout(() => {
            if (room.host && room.host.readyState === 1) {
              sendJson(room.host, { type: 'getState' });
            }
          }, 200);
        }
      } else {
        room.clients.add(ws);
        console.log(`[room ${roomId}] CLIENT connected (${room.clients.size})`);
        sendJson(ws, { type: 'hello-ok', room: roomId, role });
        // AGAD na hilingin sa host ang state para sa bagong client
        if (room.host && room.host.readyState === 1) {
          sendJson(room.host, { type: 'getState' });
        }
      }
      return;
    }

    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;

    // CLIENT → HOST (commands)
    if (role === 'client') {
      if (msg.type === 'command' || msg.type === 'getState') {
        if (room.host && room.host.readyState === 1) {
          sendJson(room.host, msg);
          if (msg.type === 'command') {
            console.log(`[room ${roomId}] CMD → HOST:`, msg.command?.type);
          }
        } else {
          console.warn(`[room ${roomId}] No HOST online for client msg:`, msg.type);
        }
      }
      return;
    }

    // HOST → ALL CLIENTS (state)
    if (role === 'host' && msg.type === 'state') {
      for (const c of room.clients) sendJson(c, msg);
      return;
    }
  });

  ws.on('close', () => {
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (role === 'host') {
      if (room.host === ws) room.host = undefined;
      console.log(`[room ${roomId}] HOST disconnected`);
    } else {
      room.clients.delete(ws);
      console.log(`[room ${roomId}] CLIENT disconnected (${room.clients.size} left)`);
    }
    if (!room.host && room.clients.size === 0) rooms.delete(roomId);
  });

  ws.on('error', () => {});
});

wss.on('listening', () => {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  console.log('\n✅ HayaHay Offline Remote Server running (ZERO INTERNET)');
  console.log(`   Local WS: ws://localhost:${PORT}`);
  ips.forEach(ip => console.log(`   LAN WS:   ws://${ip}:${PORT}`));
  console.log('');
});