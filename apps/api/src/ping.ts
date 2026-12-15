// WebSocket echo for the latency test. Runs in the Worker at the edge that
// took the connection (not a Durable Object, which lives in one place), so
// the round trip measured is visitor ↔ nearest edge.

export function handlePing(request: Request) {
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket upgrade", { status: 426, headers: { upgrade: "websocket" } });
  }
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
  server.accept();
  const colo = (request as Request & { cf?: { colo?: string } }).cf?.colo ?? null;
  server.send(JSON.stringify({ type: "hello", colo }));
  server.addEventListener("message", (event) => {
    // Echo straight back: the client timestamps send and receive.
    if (typeof event.data === "string" && event.data.length <= 256) server.send(event.data);
  });
  // Close idle sockets so a forgotten tab doesn't hold one open.
  const idle = setTimeout(() => server.close(1000, "done"), 60_000);
  server.addEventListener("close", () => clearTimeout(idle));
  return new Response(null, { status: 101, webSocket: client });
}
