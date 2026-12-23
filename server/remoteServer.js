import { WebSocketServer } from 'ws';
import os from 'os';

const PORT = 8787;
const wss = new WebSocketServer({ port: PORT });
const rooms = new Map();

function getRoom(roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, { clients: new Set() });
  return rooms.get(roomId);
}

wss.on('connection', (ws) => {
  let roomId = null;
  let role = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    if (msg.type === 'hello') {
      roomId = String(msg.room || '').toUpperCase();
      role = msg.role === 'host' ? 'host' : 'client';
      if (!roomId) { ws.close(); return; }
      const room = getRoom(roomId);
      if (role === 'host') {
        room.host = ws;
        console.log(`[room ${roomId}] HOST connected`);
      } else {
        room.clients.add(ws);
        console.log(`[room ${roomId}] CLIENT connected (${room.clients.size})`);
      }
      ws.send(JSON.stringify({ type: 'hello-ok', room: roomId, role }));
      return;
    }

    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;

    if (role === 'client' && room.host?.readyState === 1) {
      room.host.send(JSON.stringify(msg));
    } else if (role === 'host') {
      for (const c of room.clients) {
        if (c.readyState === 1) c.send(JSON.stringify(msg));
      }
    }
  });

  ws.on('close', () => {
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    if (role === 'host') room.host = undefined;
    else room.clients.delete(ws);
    if (!room.host && room.clients.size === 0) rooms.delete(roomId);
  });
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
  console.log('\n   Buksan sa phone (same WiFi):');
  ips.forEach(ip => console.log(`   👉 http://${ip}:5174`));
  console.log('');
});