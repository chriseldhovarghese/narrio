import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import type { RelayClientEvent, RelayServerEvent } from "@narrio/shared";

const port = Number.parseInt(process.env.RELAY_PORT ?? "5050", 10);

const server = createServer((request, response) => {
  if (request.url === "/healthz") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: true, service: "narrio-relay" }));
    return;
  }

  response.writeHead(404);
  response.end();
});

const wss = new WebSocketServer({ server });

wss.on("connection", (socket) => {
  const ready: RelayServerEvent = {
    type: "session.ready",
    sessionId: randomUUID()
  };

  socket.send(JSON.stringify(ready));

  socket.on("message", (raw) => {
    const event = parseClientEvent(raw.toString());
    if (!event) {
      socket.send(JSON.stringify({ type: "error", message: "Invalid relay event.", recoverable: true } satisfies RelayServerEvent));
      return;
    }

    if (event.type === "narration.request") {
      socket.send(JSON.stringify({ type: "error", message: "Narration provider is not wired yet.", recoverable: true } satisfies RelayServerEvent));
    }
  });
});

server.listen(port, () => {
  console.log(JSON.stringify({ event: "relay.started", port }));
});

function parseClientEvent(raw: string): RelayClientEvent | null {
  try {
    const parsed = JSON.parse(raw) as Partial<RelayClientEvent>;
    return typeof parsed.type === "string" ? (parsed as RelayClientEvent) : null;
  } catch {
    return null;
  }
}
