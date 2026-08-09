# MarcoCraft realtime protocol v1

Public endpoint:

`wss://YOUR-SERVICE.onrender.com/ws`

## Connection sequence

1. Client opens `/ws`.
2. Server sends `welcome`.
3. Client sends exactly one `host_world` or `join_world`.
4. Server replies with `world_snapshot`.
5. Realtime state messages can then flow both directions.

## Player state

```json
{
  "type": "player_state",
  "skin": 1,
  "position": {"x": 12.5, "y": 82, "z": -4.2},
  "rotation": {"yaw": 1.2, "pitch": -0.1},
  "velocity": {"x": 0, "y": 0, "z": 0},
  "selectedItem": "iron_pickaxe",
  "health": 20,
  "animation": "walk"
}
```

## Block edit

```json
{
  "type": "block_edit",
  "action": "break",
  "position": {"x": 5, "y": 61, "z": -2},
  "block": null
}
```

## Dropped item

```json
{
  "type": "drop_item",
  "id": "optional-client-id",
  "item": "cobblestone",
  "count": 8,
  "position": {"x": 1, "y": 70, "z": 1},
  "velocity": {"x": 0.2, "y": 0.3, "z": -0.1}
}
```

Pickup:

```json
{"type":"pickup_item","id":"drop-id"}
```

## Mob state

Only the current host can authoritatively send mob state.

```json
{
  "type": "mob_state",
  "id": "mob-17",
  "kind": "watcher",
  "position": {"x": 8, "y": 70, "z": 30},
  "health": 20,
  "animation": "stalk",
  "scaryState": "watching"
}
```

## World state

Only the host can send:

```json
{
  "type": "world_state",
  "spawn": {"x":0,"y":80,"z":0},
  "timeOfDay": 0.72,
  "weather": "rain"
}
```

## Chat

```json
{"type":"chat","text":"hello"}
```

Messages beginning with `/` are ignored. Server chat payloads include an `expiresAt` value 10 seconds after creation.

## Generic synchronized event

```json
{
  "type": "event",
  "event": "chest_open",
  "data": {"x":4,"y":70,"z":9}
}
```
