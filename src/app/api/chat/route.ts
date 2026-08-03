import { createClient, embedQuery, streamChat, type ChatMessage } from "@/lib/gemini";
import { loadStore, topK } from "@/lib/store";
import { formatTimestamp, videoUrl } from "@/lib/youtube";
import { sseEncode } from "@/lib/sse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Answer a question about an ingested channel: embed the question, retrieve the
 * top-K matching transcript chunks (cosine similarity), then stream a Gemini
 * answer that cites the source videos + timestamps.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    channelId?: string;
    question?: string;
    apiKey?: string;
    history?: ChatMessage[];
  };

  const slug = (body.channelId || "").trim();
  const question = (body.question || "").trim();
  const apiKey = (body.apiKey || "").trim();
  const history: ChatMessage[] = Array.isArray(body.history) ? body.history : [];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(sseEncode(event, data));

      try {
        if (!slug) throw new Error("No channel selected.");
        if (!question) throw new Error("Please enter a question.");
        if (!apiKey) throw new Error("Gemini API key is required.");

        const store = loadStore(slug);
        if (!store.chunks.length)
          throw new Error("This channel has no ingested transcripts yet. Ingest it first.");

        const client = createClient(apiKey);
        send("stage", { stage: "retrieving" });
        const qVec = await embedQuery(client, question);
        const hits = topK(qVec, store, 8);

        const context = hits
          .map((h, i) => {
            const stamp = formatTimestamp(h.startSec);
            const link = videoUrl(h.videoId, h.startSec);
            return `[#${i + 1}] From "${h.title}" at ${stamp} (${link}):\n${h.text}`;
          })
          .join("\n\n---\n\n");

        const system =
          "You answer questions about a YouTube channel's videos using ONLY the provided transcript excerpts. Each excerpt lists the video title, a timestamp, and a link. When you rely on an excerpt, cite it like [#1] and name the video title and timestamp. If the excerpts don't contain the answer, say you couldn't find it in the channel's transcripts. Be concise.";

        send(
          "sources",
          hits.map((h, i) => ({
            index: i + 1,
            title: h.title,
            url: videoUrl(h.videoId, h.startSec),
            startSec: h.startSec,
            endSec: h.endSec,
            stamp: formatTimestamp(h.startSec),
          }))
        );

        for await (const tok of streamChat(client, { system, context, question, history })) {
          send("token", { text: tok });
        }
        send("done", { ok: true });
      } catch (e) {
        send("error", { message: e instanceof Error ? e.message : String(e) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
