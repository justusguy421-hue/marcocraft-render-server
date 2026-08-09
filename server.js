const http = require("http");
const crypto = require("crypto");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT || 10000);
const MAX_MESSAGE_BYTES = Number(process.env.MAX_MESSAGE_BYTES || 262144);
const ROOM_IDLE_MS = Number(process.env.ROOM_IDLE_MS || 15 * 60 * 1000);
const MAX_CLIENTS_PER_WORLD = Number(process.env.MAX_CLIENTS_PER_WORLD || 24);

const worlds = new Map();

function now() {
  return Date.now();
}

function cleanId(value, fallback = "") {
  const text = String(value ?? fallback).trim();
  return text.replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 80);
}

function cleanUsername(value) {
  const text = String(value ?? "Player").trim().replace(/\s+/g, " ");
  return text.slice(0, 24) || "Player";
}

function makeId(prefix = "id") {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

function getWorld(worldId) {
  let world = worlds.get(worldId);
  if (!world) {
    world = {
      id: worldId,
      createdAt: now(),
      updatedAt: now(),
      hostClientId: null,
      spawn: { x: 0, y: 80, z: 0 },
      clients: new Set(),
      players: new Map(),
      droppedItems: new Map(),
      mobs: new Map(),
      blockEdits: new Map(),
      timeOfDay: 0.25,
      weather: "clear",
      metadata: {}
    };
    worlds.set(worldId, world);
  }
  world.updatedAt = now();
  return world;
}

function serializableWorld(world) {
  return {
    type: "world_snapshot",
    worldId: world.id,
    hostClientId: world.hostClientId,
    spawn: world.spawn,
    players: [...world.players.values()],
    droppedItems: [...world.droppedItems.values()],
    mobs: [...world.mobs.values()],
    blockEdits: [...world.blockEdits.values()],
    timeOfDay: world.timeOfDay,
    weather: world.weather,
    metadata: world.metadata,
    serverTime: now()
  };
}

function safeSend(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {}
}

function broadcast(world, payload, exceptClientId = null) {
  const message = JSON.stringify(payload);
  for (const ws of world.clients) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (exceptClientId && ws.clientId === exceptClientId) continue;
    try {
      ws.send(message);
    } catch {}
  }
}

function removeClient(ws) {
  if (!ws.worldId) return;
  const world = worlds.get(ws.worldId);
  if (!world) return;

  world.clients.delete(ws);
  world.players.delete(ws.clientId);
  world.updatedAt = now();

  if (world.hostClientId === ws.clientId) {
    world.hostClientId = null;
    const next = [...world.clients].find(client => client.readyState === WebSocket.OPEN);
    if (next) {
      world.hostClientId = next.clientId;
      next.isHost = true;
      safeSend(next, { type: "host_changed", hostClientId: next.clientId, youAreHost: true });
    }
  }

  broadcast(world, {
    type: "player_left",
    clientId: ws.clientId,
    hostClientId: world.hostClientId,
    serverTime: now()
  });
}

function acceptWorldMessage(ws, msg) {
  const world = worlds.get(ws.worldId);
  if (!world) return;

  const type = String(msg.type || "");
  world.updatedAt = now();

  if (type === "player_state") {
    const previous = world.players.get(ws.clientId) || {};
    const player = {
      ...previous,
      clientId: ws.clientId,
      username: ws.username,
      skin: Number.isFinite(Number(msg.skin)) ? Number(msg.skin) : previous.skin ?? 0,
      position: msg.position || previous.position || world.spawn,
      rotation: msg.rotation || previous.rotation || { yaw: 0, pitch: 0 },
      velocity: msg.velocity || previous.velocity || { x: 0, y: 0, z: 0 },
      selectedItem: msg.selectedItem ?? previous.selectedItem ?? null,
      health: Number.isFinite(Number(msg.health)) ? Number(msg.health) : previous.health ?? 20,
      animation: String(msg.animation || previous.animation || "idle").slice(0, 32),
      updatedAt: now()
    };
    world.players.set(ws.clientId, player);
    broadcast(world, { type: "player_state", player }, ws.clientId);
    return;
  }

  if (type === "block_edit") {
    const p = msg.position || {};
    const x = Math.trunc(Number(p.x));
    const y = Math.trunc(Number(p.y));
    const z = Math.trunc(Number(p.z));
    if (![x, y, z].every(Number.isFinite)) return;
    const key = `${x},${y},${z}`;
    const edit = {
      id: key,
      position: { x, y, z },
      block: msg.block ?? null,
      action: msg.action === "place" ? "place" : "break",
      by: ws.clientId,
      serverTime: now()
    };
    world.blockEdits.set(key, edit);
    broadcast(world, { type: "block_edit", edit });
    return;
  }

  if (type === "drop_item") {
    const id = cleanId(msg.id) || makeId("drop");
    const drop = {
      id,
      item: msg.item ?? null,
      count: Math.max(1, Math.min(999, Math.trunc(Number(msg.count) || 1))),
      position: msg.position || world.spawn,
      velocity: msg.velocity || { x: 0, y: 0, z: 0 },
      ownerClientId: ws.clientId,
      createdAt: now()
    };
    world.droppedItems.set(id, drop);
    broadcast(world, { type: "drop_item", drop });
    return;
  }

  if (type === "pickup_item") {
    const id = cleanId(msg.id);
    if (!id || !world.droppedItems.has(id)) return;
    const drop = world.droppedItems.get(id);
    world.droppedItems.delete(id);
    broadcast(world, { type: "pickup_item", id, drop, by: ws.clientId });
    return;
  }

  if (type === "mob_state") {
    if (!ws.isHost) return;
    const id = cleanId(msg.id) || makeId("mob");
    const mob = {
      id,
      kind: cleanId(msg.kind, "mob").slice(0, 40),
      position: msg.position || world.spawn,
      rotation: msg.rotation || { yaw: 0, pitch: 0 },
      health: Number.isFinite(Number(msg.health)) ? Number(msg.health) : 20,
      animation: String(msg.animation || "idle").slice(0, 32),
      scaryState: String(msg.scaryState || "").slice(0, 32),
      updatedAt: now()
    };
    world.mobs.set(id, mob);
    broadcast(world, { type: "mob_state", mob }, ws.clientId);
    return;
  }

  if (type === "mob_remove") {
    if (!ws.isHost) return;
    const id = cleanId(msg.id);
    if (!id) return;
    world.mobs.delete(id);
    broadcast(world, { type: "mob_remove", id });
    return;
  }

  if (type === "world_state") {
    if (!ws.isHost) return;
    if (msg.spawn && typeof msg.spawn === "object") world.spawn = msg.spawn;
    if (Number.isFinite(Number(msg.timeOfDay))) world.timeOfDay = Number(msg.timeOfDay);
    if (msg.weather != null) world.weather = String(msg.weather).slice(0, 32);
    if (msg.metadata && typeof msg.metadata === "object") {
      world.metadata = { ...world.metadata, ...msg.metadata };
    }
    broadcast(world, {
      type: "world_state",
      spawn: world.spawn,
      timeOfDay: world.timeOfDay,
      weather: world.weather,
      metadata: world.metadata,
      serverTime: now()
    });
    return;
  }

  if (type === "chat") {
    const text = String(msg.text || "").trim().slice(0, 300);
    if (!text || text.startsWith("/")) return;
    broadcast(world, {
      type: "chat",
      id: makeId("chat"),
      clientId: ws.clientId,
      username: ws.username,
      text,
      createdAt: now(),
      expiresAt: now() + 10000
    });
    return;
  }

  if (type === "event") {
    const eventName = cleanId(msg.event).slice(0, 48);
    if (!eventName) return;
    broadcast(world, {
      type: "event",
      event: eventName,
      data: msg.data ?? null,
      by: ws.clientId,
      serverTime: now()
    }, msg.echo === true ? null : ws.clientId);
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/" || url.pathname === "/health") {
    const body = JSON.stringify({
      ok: true,
      service: "MarcoCraft Render.com Realtime Server",
      websocket: "/ws",
      worlds: worlds.size,
      serverTime: now()
    });
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(body);
    return;
  }

  if (url.pathname === "/worlds") {
    const body = JSON.stringify({
      worlds: [...worlds.values()].map(world => ({
        id: world.id,
        players: world.clients.size,
        hasHost: !!world.hostClientId,
        updatedAt: world.updatedAt
      }))
    });
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(body);
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ ok: false, error: "not_found" }));
});

const wss = new WebSocketServer({
  server,
  path: "/ws",
  maxPayload: MAX_MESSAGE_BYTES,
  perMessageDeflate: false
});

wss.on("connection", (ws) => {
  ws.clientId = makeId("player");
  ws.worldId = null;
  ws.username = "Player";
  ws.isHost = false;
  ws.messageCount = 0;
  ws.messageWindowStarted = now();

  safeSend(ws, {
    type: "welcome",
    clientId: ws.clientId,
    protocol: 1,
    serverTime: now()
  });

  ws.on("message", (data, isBinary) => {
    if (isBinary) return;

    if (now() - ws.messageWindowStarted > 1000) {
      ws.messageWindowStarted = now();
      ws.messageCount = 0;
    }
    ws.messageCount += 1;
    if (ws.messageCount > 120) {
      ws.close(1008, "rate_limit");
      return;
    }

    let msg;
    try {
      msg = JSON.parse(data.toString("utf8"));
    } catch {
      safeSend(ws, { type: "error", error: "invalid_json" });
      return;
    }

    if (!msg || typeof msg !== "object") return;

    if (!ws.worldId) {
      if (msg.type !== "join_world" && msg.type !== "host_world") {
        safeSend(ws, { type: "error", error: "join_world_first" });
        return;
      }

      const worldId = cleanId(msg.worldId);
      if (!worldId) {
        safeSend(ws, { type: "error", error: "invalid_world_id" });
        return;
      }

      const world = getWorld(worldId);
      if (world.clients.size >= MAX_CLIENTS_PER_WORLD) {
        safeSend(ws, { type: "error", error: "world_full" });
        ws.close(1008, "world_full");
        return;
      }

      ws.worldId = worldId;
      ws.username = cleanUsername(msg.username);
      ws.isHost = msg.type === "host_world" && !world.hostClientId;

      if (ws.isHost) {
        world.hostClientId = ws.clientId;
        if (msg.spawn && typeof msg.spawn === "object") world.spawn = msg.spawn;
        if (msg.metadata && typeof msg.metadata === "object") world.metadata = msg.metadata;
      }

      world.clients.add(ws);
      world.players.set(ws.clientId, {
        clientId: ws.clientId,
        username: ws.username,
        skin: Number.isFinite(Number(msg.skin)) ? Number(msg.skin) : 0,
        position: world.spawn,
        rotation: { yaw: 0, pitch: 0 },
        selectedItem: null,
        health: 20,
        animation: "idle",
        updatedAt: now()
      });

      safeSend(ws, {
        ...serializableWorld(world),
        youAreHost: ws.isHost,
        yourClientId: ws.clientId
      });

      broadcast(world, {
        type: "player_joined",
        player: world.players.get(ws.clientId),
        hostClientId: world.hostClientId,
        serverTime: now()
      }, ws.clientId);

      return;
    }

    acceptWorldMessage(ws, msg);
  });

  ws.on("close", () => removeClient(ws));
  ws.on("error", () => removeClient(ws));
});

setInterval(() => {
  const cutoff = now() - ROOM_IDLE_MS;
  for (const [worldId, world] of worlds) {
    if (world.clients.size === 0 && world.updatedAt < cutoff) {
      worlds.delete(worldId);
    }
  }
}, 60_000).unref();

server.listen(PORT, "0.0.0.0", () => {
  console.log(`MarcoCraft realtime server listening on 0.0.0.0:${PORT}`);
  console.log(`WebSocket path: /ws`);
});
