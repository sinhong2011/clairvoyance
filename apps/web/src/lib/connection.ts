import { describeConnection, type Connection } from "@clairvoyance/core";
import { query } from "@solidjs/router";
import { getRequestEvent, isServer } from "@solidjs/web";

/**
 * The visitor's connection as the edge sees it. On the server it comes straight
 * off the incoming request (`request.cf`), so the first paint already shows the
 * IP; on a client-side navigation it is fetched from /api/ip.
 */
export const getConnection = query(async (): Promise<Connection | null> => {
  if (isServer) {
    const event = getRequestEvent();
    return event ? describeConnection(event.request) : null;
  }
  const res = await fetch("/api/ip", { headers: { accept: "application/json" } });
  return res.ok ? ((await res.json()) as Connection) : null;
}, "connection");
