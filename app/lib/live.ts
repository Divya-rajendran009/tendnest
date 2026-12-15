import { API_URL } from "./api";

export type LiveMessage = { event: string; data: unknown; id?: string };

type StreamHandlers = {
  onMessage: (message: LiveMessage) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
  /** The token was rejected; the stream stops and does not retry. */
  onUnauthorized?: () => void;
};

const MAX_RETRY_MS = 30_000;

function parseBlock(block: string): LiveMessage | null {
  let event = "message";
  let id: string | undefined;
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
    else if (field === "id") id = value;
  }
  if (data.length === 0) return null;
  let parsed: unknown = data.join("\n");
  try {
    parsed = JSON.parse(parsed as string);
  } catch {
    // Not JSON; pass the text through.
  }
  return { event, data: parsed, ...(id ? { id } : {}) };
}

/**
 * Opens the live event stream (server-sent events). The browser's EventSource cannot send an
 * Authorization header, so this reads the stream with fetch. Reconnects with backoff until stopped.
 * Returns a function that closes the stream.
 */
export function openLiveStream(token: string, handlers: StreamHandlers): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let retryMs = 1000;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  async function connect(): Promise<void> {
    if (stopped) return;
    controller = new AbortController();
    let connected = false;
    try {
      // POST, because some hosts hold back streamed GET responses.
      const response = await fetch(API_URL + "/v1/events", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" },
        signal: controller.signal,
        cache: "no-store",
      });
      if (response.status === 401) {
        stopped = true;
        handlers.onUnauthorized?.();
        return;
      }
      if (!response.ok || !response.body) throw new Error("Live updates are unavailable (" + response.status + ").");

      connected = true;
      retryMs = 1000;
      handlers.onConnected?.();

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const message = parseBlock(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
          if (message) handlers.onMessage(message);
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch {
      // Network drop or abort; handled below.
    }
    if (connected) handlers.onDisconnected?.();
    if (stopped) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void connect();
    }, retryMs);
    retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
  }

  void connect();
  return () => {
    stopped = true;
    if (retryTimer) clearTimeout(retryTimer);
    controller?.abort();
  };
}
