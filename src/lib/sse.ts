/** Encode a single Server-Sent Event as bytes for a ReadableStream. */
export function sseEncode(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Parse one raw SSE block (text between blank-line separators) into {event,data}. */
export function parseSSE(raw: string): { event: string; data: Record<string, unknown> } {
  let event = "";
  let data = "";
  for (const line of raw.split("\n")) {
    if (line.startsWith("event: ")) event = line.slice(7).trim();
    else if (line.startsWith("data: ")) data = line.slice(6);
  }
  let parsed: Record<string, unknown> = {};
  if (data) {
    try {
      parsed = JSON.parse(data);
    } catch {
      parsed = { raw: data };
    }
  }
  return { event, data: parsed };
}
