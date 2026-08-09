# MarcoCraft Render.com Realtime Server

This is the realtime WebSocket/world-state service for MarcoCraft.

It is **not a GPU frame renderer**. It is the Render.com WebSocket server that holds and relays realtime game state so MarcoCraft clients can synchronize through a public `wss://...onrender.com/ws` endpoint.

## Endpoints

- `GET /health` - health/status
- `GET /worlds` - active in-memory worlds
- `WSS /ws` - realtime MarcoCraft WebSocket

## Deploy

The repository contains `render.yaml`.

On Render:

1. Sign into the Render account you want to use.
2. Create a Blueprint from this GitHub repo, or use the Deploy to Render page.
3. Approve the Blueprint.
4. Wait for the service to become Live.

Render should give the service an address similar to:

`https://marcocraft-render-server.onrender.com`

MarcoCraft connects to:

`wss://marcocraft-render-server.onrender.com/ws`

If the exact service name is already taken, Render will give you a different `onrender.com` hostname. Use the exact hostname shown in the Render dashboard.

## Git commits

`render.yaml` uses:

`autoDeployTrigger: commit`

So commits pushed to the linked branch trigger deployment.

## Protocol

First message from server:

```json
{"type":"welcome","clientId":"player_...","protocol":1}
```

Host a world:

```json
{
  "type": "host_world",
  "worldId": "my-world-id",
  "username": "Player",
  "skin": 0,
  "spawn": {"x":0,"y":80,"z":0}
}
```

Join a world:

```json
{
  "type": "join_world",
  "worldId": "my-world-id",
  "username": "Player",
  "skin": 2
}
```

Supported realtime message types include:

- `player_state`
- `block_edit`
- `drop_item`
- `pickup_item`
- `mob_state` (host authoritative)
- `mob_remove` (host authoritative)
- `world_state` (host authoritative)
- `chat` (slash commands are rejected)
- `event`

Chat messages include `expiresAt` exactly 10 seconds after creation.

## State model

This first version keeps active world state in memory. If the Render service restarts, that in-memory relay state resets. MarcoCraft world saves remain client/world-save data; this service is not a save database.
