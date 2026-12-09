import express from 'express';
import { createServer } from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';

type OnlinePlayer = {
  id: string;
  uid?: string;
  name: string;
  carId: string;
  color: string;
  wheels: string;
  spoiler: string;
  joinedAt: number;
  finished: boolean;
  finishTime: number | null;
  ws: WebSocket;
};

type RaceRoom = {
  code: string;
  isPublic: boolean;
  hostId: string;
  status: 'lobby' | 'racing';
  trackId: string;
  laps: number;
  startAt: number;
  players: Map<string, OnlinePlayer>;
};

type SocketMeta = {
  clientId: string;
  roomCode: string | null;
  alive: boolean;
};

const MAX_PLAYERS = 8;
const VALID_TRACKS = new Set(['city', 'desert', 'mountain', 'coast', 'coastal', 'neon', 'harbor', 'downtown', 'canyon', 'dunes', 'oasis', 'summit', 'forest', 'village', 'bay', 'cliffs', 'marina', 'speedway', 'airfield', 'stormline']);
const rooms = new Map<string, RaceRoom>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function sanitizeCode(raw: unknown): string {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizeTrack(raw: unknown): string {
  const id = String(raw || 'city');
  return VALID_TRACKS.has(id) ? id : 'city';
}

function sanitizeLaps(raw: unknown): number {
  const n = Number(raw);
  if (n === 1 || n === 3 || n === 5) return n;
  return 3;
}

function sanitizeUid(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  return clean.length > 0 ? clean : undefined;
}

function serializePlayer(p: OnlinePlayer) {
  return {
    id: p.id,
    uid: p.uid,
    name: p.name,
    carId: p.carId,
    color: p.color,
    wheels: p.wheels,
    spoiler: p.spoiler,
    joinedAt: p.joinedAt,
    finished: p.finished,
    finishTime: p.finishTime
  };
}

function serializeRoom(room: RaceRoom) {
  return {
    code: room.code,
    isPublic: room.isPublic,
    hostId: room.hostId,
    status: room.status,
    trackId: room.trackId,
    laps: room.laps,
    startAt: room.startAt,
    players: Array.from(room.players.values())
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map(serializePlayer)
  };
}

function sendJson(ws: WebSocket, type: string, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, payload }));
  }
}

function broadcastRoom(room: RaceRoom, type: string, payload: unknown, excludeId?: string) {
  const msg = JSON.stringify({ type, payload });
  for (const player of room.players.values()) {
    if (excludeId && player.id === excludeId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(msg);
    }
  }
}

function removeFromRoom(ws: WebSocket) {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomCode) return;

  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;

  room.players.delete(meta.clientId);
  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === meta.clientId) {
    const sorted = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    room.hostId = sorted[0].id;
  }

  broadcastRoom(room, 'room:sync', serializeRoom(room));
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = [];
    for (const room of rooms.values()) {
      if (!room.isPublic || room.players.size === 0) continue;
      const host = room.players.get(room.hostId);
      list.push({
        code: room.code,
        hostName: host?.name || 'Host',
        trackId: room.trackId,
        laps: room.laps,
        status: room.status,
        playerCount: room.players.size,
        maxPlayers: MAX_PLAYERS
      });
    }
    res.json({ rooms: list });
  });

  const server = createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = crypto.randomUUID();
    socketMeta.set(ws, { clientId, roomCode: null, alive: true });

    ws.on('pong', () => {
      const m = socketMeta.get(ws);
      if (m) m.alive = true;
    });

    ws.on('message', (raw) => {
      const meta = socketMeta.get(ws);
      if (!meta) return;

      let msg: { type?: string; payload?: Record<string, unknown> };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const type = msg.type;
      const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {};

      if (type === 'room:join') {
        const code = sanitizeCode(payload.code);
        if (code.length < 4) {
          sendJson(ws, 'room:error', { message: 'Room code must be 4-6 characters.' });
          return;
        }

        removeFromRoom(ws);

        let room = rooms.get(code);
        if (!room) {
          room = {
            code,
            isPublic: payload.isPublic !== false,
            hostId: clientId,
            status: 'lobby',
            trackId: sanitizeTrack(payload.trackId),
            laps: sanitizeLaps(payload.laps),
            startAt: 0,
            players: new Map()
          };
          rooms.set(code, room);
        } else if (room.players.size >= MAX_PLAYERS) {
          sendJson(ws, 'room:error', { message: 'Room is full (8 drivers max).' });
          return;
        }

        const prof = (payload.profile && typeof payload.profile === 'object' ? payload.profile : {}) as Record<string, unknown>;
        const player: OnlinePlayer = {
          id: clientId,
          uid: sanitizeUid(prof.uid),
          name: String(prof.name || 'Driver').replace(/[<>]/g, '').trim().slice(0, 16) || 'Driver',
          carId: String(prof.carId || 'bmw').slice(0, 24),
          color: String(prof.color || '#2563eb').slice(0, 16),
          wheels: String(prof.wheels || '5spoke').slice(0, 24),
          spoiler: String(prof.spoiler || 'street').slice(0, 24),
          joinedAt: Date.now(),
          finished: false,
          finishTime: null,
          ws
        };

        room.players.set(clientId, player);
        meta.roomCode = code;

        const snap = serializeRoom(room);
        sendJson(ws, 'room:joined', { selfId: clientId, room: snap });
        broadcastRoom(room, 'room:sync', snap, clientId);
        return;
      }

      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const player = room.players.get(meta.clientId);
      if (!player) return;

      if (type === 'room:updateProfile') {
        if ('uid' in payload) {
          player.uid = sanitizeUid(payload.uid);
        }
        if (typeof payload.name === 'string') {
          player.name = payload.name.replace(/[<>]/g, '').trim().slice(0, 16) || player.name;
        }
        if (typeof payload.carId === 'string') player.carId = payload.carId.slice(0, 24);
        if (typeof payload.color === 'string') player.color = payload.color.slice(0, 16);
        if (typeof payload.wheels === 'string') player.wheels = payload.wheels.slice(0, 24);
        if (typeof payload.spoiler === 'string') player.spoiler = payload.spoiler.slice(0, 24);
        broadcastRoom(room, 'room:sync', serializeRoom(room));
      } else if (type === 'room:updateSettings') {
        if (room.hostId !== meta.clientId || room.status === 'racing') return;
        if (payload.trackId !== undefined) room.trackId = sanitizeTrack(payload.trackId);
        if (payload.laps !== undefined) room.laps = sanitizeLaps(payload.laps);
        if (typeof payload.isPublic === 'boolean') room.isPublic = payload.isPublic;
        broadcastRoom(room, 'room:sync', serializeRoom(room));
      } else if (type === 'room:start') {
        if (room.hostId !== meta.clientId) return;
        room.trackId = sanitizeTrack(payload.trackId ?? room.trackId);
        room.laps = sanitizeLaps(payload.laps ?? room.laps);
        room.status = 'racing';
        room.startAt = Date.now() + 3400;
        const grid = Array.from(room.players.values())
          .sort((a, b) => a.joinedAt - b.joinedAt)
          .map((p) => {
            p.finished = false;
            p.finishTime = null;
            return p.id;
          });
        broadcastRoom(room, 'race:start', {
          trackId: room.trackId,
          laps: room.laps,
          startAt: room.startAt,
          grid
        });
        broadcastRoom(room, 'room:sync', serializeRoom(room));
      } else if (type === 'race:state') {
        broadcastRoom(room, 'race:state', {
          id: meta.clientId,
          x: Number(payload.x) || 0,
          z: Number(payload.z) || 0,
          h: Number(payload.h) || 0,
          vx: Number(payload.vx) || 0,
          vz: Number(payload.vz) || 0,
          v: Number(payload.v) || 0,
          lap: Number(payload.lap) || 1,
          s: Number(payload.s) || 0,
          n: Boolean(payload.n),
          d: Boolean(payload.d),
          steer: Number(payload.steer) || 0,
          brake: Boolean(payload.brake)
        }, meta.clientId);
      } else if (type === 'race:finish') {
        const time = Math.max(0, Number(payload.time) || 0);
        player.finished = true;
        player.finishTime = time;
        broadcastRoom(room, 'race:finish', { id: meta.clientId, time });
        broadcastRoom(room, 'room:sync', serializeRoom(room));
      } else if (type === 'room:returnLobby') {
        if (room.hostId !== meta.clientId) return;
        room.status = 'lobby';
        room.startAt = 0;
        room.players.forEach((p) => {
          p.finished = false;
          p.finishTime = null;
        });
        broadcastRoom(room, 'room:sync', serializeRoom(room));
      } else if (type === 'room:leave') {
        removeFromRoom(ws);
      }
    });

    ws.on('close', () => {
      removeFromRoom(ws);
    });
  });

  setInterval(() => {
    wss.clients.forEach((ws) => {
      const m = socketMeta.get(ws);
      if (!m) return;
      if (!m.alive) {
        removeFromRoom(ws);
        ws.terminate();
        return;
      }
      m.alive = false;
      ws.ping();
    });
  }, 15000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const idx = path.join(distDir, 'index.html');
      if (fs.existsSync(idx)) res.sendFile(idx);
      else res.status(404).send('Build not found');
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Rush Racing server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
