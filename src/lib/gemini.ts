// Gemini client: embeddings + streaming chat. Written defensively so it works
// across small SDK differences in the response shapes.

import { GoogleGenAI } from "@google/genai";

export const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
export const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || "gemini-3.1-flash-lite";

export interface ChatMessage {
  role: "user" | "model";
  content: string;
}

export function createClient(apiKey: string): GoogleGenAI {
  if (!apiKey) throw new Error("Missing Gemini API key.");
  return new GoogleGenAI({ apiKey });
}

/** Normalize the many possible embedding response shapes into number[][]. */
function extractEmbeddings(resp: unknown): number[][] {
  const r = resp as Record<string, unknown>;
  if (Array.isArray(r?.embeddings)) {
    return r.embeddings.map((e: unknown) => {
      const o = e as Record<string, unknown>;
      if (Array.isArray(o?.values)) return o.values as number[];
      if (Array.isArray(e)) return e as number[];
      return [];
    });
  }
  if (r?.embedding) {
    if (Array.isArray((r.embedding as Record<string, unknown>)?.values)) {
      return [(r.embedding as Record<string, unknown>).values as number[]];
    }
    if (Array.isArray(r.embedding)) {
      return r.embedding.map((e: unknown) => {
        const o = e as Record<string, unknown>;
        return Array.isArray(o?.values) ? (o.values as number[]) : [];
      });
    }
  }
  return [];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function embedOne(
  client: GoogleGenAI,
  text: string,
  taskType: string = "RETRIEVAL_DOCUMENT"
): Promise<number[]> {
  const resp = await client.models.embedContent({
    model: EMBED_MODEL,
    contents: text,
    config: { taskType },
  });
  const v = extractEmbeddings(resp);
  return v[0] ?? [];
}

/** Embed a list of texts in batches of 100 with light pacing + retry on 429. */
export async function embedBatch(
  client: GoogleGenAI,
  texts: string[]
): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
    let vecs: number[][] = [];
    try {
      const resp = await client.models.embedContent({
        model: EMBED_MODEL,
        contents: (batch.length === 1 ? batch[0] : batch) as unknown as Parameters<
          typeof client.models.embedContent
        >[0]["contents"],
        config: { taskType: "RETRIEVAL_DOCUMENT" },
      });
      vecs = extractEmbeddings(resp);
      // If the SDK treated the array as a single content, fall back to one-by-one.
      if (batch.length > 1 && vecs.length === 1) {
        vecs = [];
        for (const t of batch) vecs.push(await embedOne(client, t));
      }
    } catch (e) {
      if (shouldRetry(e) && batch.length > 1) {
        for (const t of batch) vecs.push(await embedWithRetry(client, t));
      } else if (batch.length === 1) {
        vecs.push(await embedWithRetry(client, batch[0]));
      } else {
        throw e;
      }
    }
    out.push(...vecs);
    if (i + 100 < texts.length) await sleep(120);
  }
  return out;
}

async function embedWithRetry(client: GoogleGenAI, text: string): Promise<number[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await embedOne(client, text);
    } catch (e) {
      if (!shouldRetry(e) || attempt === 2) throw e;
      await sleep(1000 * (attempt + 1) * 2);
    }
  }
  return [];
}

function shouldRetry(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /429|rate.?limit|overload|quota|resource.*exhaust|503/i.test(msg);
}

export async function embedQuery(client: GoogleGenAI, text: string): Promise<number[]> {
  return embedWithRetryQuery(client, text);
}

/** Embed a user's search query with RETRIEVAL_QUERY task type for best match. */
async function embedWithRetryQuery(client: GoogleGenAI, text: string): Promise<number[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await embedOne(client, text, "RETRIEVAL_QUERY");
    } catch (e) {
      if (!shouldRetry(e) || attempt === 2) throw e;
      await sleep(1000 * (attempt + 1) * 2);
    }
  }
  return [];
}

/**
 * Pre-flight check: verify the API key works by embedding a trivial string.
 * Throws the real SDK error (e.g. "API key not valid") so callers can surface
 * it to the user before committing to a long ingestion run.
 */
export async function verifyApiKey(client: GoogleGenAI): Promise<void> {
  await embedOne(client, "test");
}

/** Stream the chat answer token-by-token (yields incremental text strings). */
export async function* streamChat(
  client: GoogleGenAI,
  opts: { system: string; context: string; question: string; history: ChatMessage[] }
): AsyncGenerator<string> {
  const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];
  let history = opts.history;
  // Gemini requires contents to start with a user turn.
  while (history.length && history[0].role !== "user") history = history.slice(1);
  for (const m of history) {
    contents.push({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content }] });
  }
  contents.push({ role: "user", parts: [{ text: `${opts.context}\n\nQuestion: ${opts.question}` }] });

  const stream = await client.models.generateContentStream({
    model: CHAT_MODEL,
    contents: contents as unknown as Parameters<
      typeof client.models.generateContentStream
    >[0]["contents"],
    config: { systemInstruction: opts.system, temperature: 0.3 },
  });

  for await (const chunk of stream as AsyncIterable<{ text?: string }>) {
    const t = chunk?.text;
    if (typeof t === "string" && t) yield t;
  }
}
