const WebSocket = require("ws");

const url = process.argv[2];
if (!url) {
  console.error("Usage: node test-client.js wss://YOUR-SERVICE.onrender.com/ws");
  process.exit(1);
}

const ws = new WebSocket(url);

ws.on("open", () => {
  console.log("CONNECTED");
  ws.send(JSON.stringify({
    type: "host_world",
    worldId: "server-test",
    username: "ServerTest",
    skin: 0,
    spawn: { x: 0, y: 80, z: 0 }
  }));
});

ws.on("message", data => {
  console.log("RECEIVED:", data.toString());
  const msg = JSON.parse(data.toString());
  if (msg.type === "world_snapshot") {
    console.log("TEST PASSED");
    ws.close();
  }
});

ws.on("error", err => {
  console.error("TEST FAILED:", err.message);
  process.exitCode = 1;
});
