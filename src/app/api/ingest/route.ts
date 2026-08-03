import { normalizeChannelUrl, videoUrl } from "@/lib/youtube";
import { listChannelVideos, downloadTranscript, isYtDlpAvailable } from "@/lib/ytdlp";
import { chunkSegments } from "@/lib/chunker";
import { createClient, embedBatch, verifyApiKey } from "@/lib/gemini";
import {
  ensureChannelDirs,
  loadStore,
  saveStore,
  loadTranscript,
  saveTranscript,
  embeddedVideoIds,
  appendChunks,
  type Store,
  type VideoRecord,
  type TranscriptCache,
} from "@/lib/store";
import { segmentsToText, type Segment } from "@/lib/transcript";
import { sseEncode } from "@/lib/sse";
import { runPool } from "@/lib/pool";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Ingest a YouTube channel: list every video, download each transcript (with a
 * local cache), chunk it, embed the chunks, and persist to a vector store.
 * Progress is streamed to the client as Server-Sent Events.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    channelUrl?: string;
    apiKey?: string;
    all?: boolean;
    limit?: number;
  };

  const channelUrl = (body.channelUrl || "").trim();
  const apiKey = (body.apiKey || "").trim();
  const all = !!body.all;
  const limitNum = typeof body.limit === "number" ? body.limit : NaN;
  const limit = Number.isFinite(limitNum) && limitNum > 0 ? Math.floor(limitNum) : undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(sseEncode(event, data));

      try {
        if (!channelUrl) throw new Error("Channel URL is required.");
        if (!apiKey) throw new Error("Gemini API key is required.");

        const available = await isYtDlpAvailable();
        if (!available)
          throw new Error("yt-dlp is not installed. Run: pip install yt-dlp");

        const { url, slug } = normalizeChannelUrl(channelUrl);
        ensureChannelDirs(slug);
        const client = createClient(apiKey);

        // Pre-flight: verify the Gemini API key works before spending minutes
        // listing/downloading. Throws the real SDK error on a bad key.
        try {
          await verifyApiKey(client);
        } catch (e) {
          throw new Error(
            "Gemini API key check failed: " +
              (e instanceof Error ? e.message : String(e)) +
              " — make sure you pasted a valid key from Google AI Studio."
          );
        }

        send("stage", { stage: "listing" });
        const cap = all ? undefined : limit && limit > 0 ? limit : 200;
        const { videos, channelTitle, stderr } = await listChannelVideos(url, { limit: cap });
        if (videos.length === 0)
          throw new Error(
            "No videos found for that URL." + (stderr ? " " + stderr.slice(0, 200) : "")
          );

        const store: Store = loadStore(slug);
        store.channelUrl = url;
        if (channelTitle) store.channelTitle = channelTitle;
        const prev = new Map(store.videos.map((v) => [v.id, v]));
        store.videos = videos.map((v) => {
          const existing = prev.get(v.id);
          return {
            id: v.id,
            title: v.title,
            duration: v.duration,
            uploadDate: v.uploadDate,
            status: existing?.status ?? ("pending" as VideoRecord["status"]),
          };
        });
        saveStore(slug, store);
        send("stage", { stage: "ingesting" });

        let done = 0;
        let okCount = 0;
        let noCount = 0;
        let errCount = 0;
        let chunksAdded = 0;
        const alreadyEmbedded = embeddedVideoIds(slug);

        // Serialize all mutations of the shared store.json to avoid lost writes.
        let chain: Promise<void> = Promise.resolve();
        const serialize = (fn: () => void | Promise<void>): Promise<void> => {
          const run = (): Promise<void> => Promise.resolve().then(fn);
          chain = chain.then(run, run);
          return chain;
        };

        await runPool(videos, 4, async (meta) => {
          let status: VideoRecord["status"] = "error";
          let segs: Segment[] = [];
          // An embedding failure (distinct from transcript-download failures,
          // which are recorded in the transcript cache). Surfaced to the UI so
          // the user can see the REAL reason a video produced 0 chunks.
          let embedError: string | undefined;
          let embedHint: string | undefined;
          try {
            const cached = loadTranscript(slug, meta.id);
            if (cached) {
              status = cached.status;
              segs = cached.segments || [];
            } else {
              const res = await downloadTranscript(meta.id);
              status = res.ok ? "ok" : res.status;
              segs = res.ok ? res.segments : [];
              const tc: TranscriptCache = {
                videoId: meta.id,
                title: meta.title,
                url: videoUrl(meta.id),
                status,
                segments: segs,
                plainText: segmentsToText(segs),
                error: res.ok ? undefined : res.error,
                hint: res.ok ? undefined : res.hint,
              };
              saveTranscript(slug, tc);
            }

            if (status === "ok" && segs.length && !alreadyEmbedded.has(meta.id)) {
              const chunks = chunkSegments(segs, {
                videoId: meta.id,
                title: meta.title,
                url: videoUrl(meta.id),
              });
              if (chunks.length) {
                // Embedding is wrapped in its own try/catch so that an
                // embedding failure (bad API key, quota, model error, etc.)
                // does NOT overwrite the transcript's "ok" status. The
                // transcript stays valid; the user sees the real embedding
                // error and can re-run after fixing the key.
                try {
                  const vecs = await embedBatch(
                    client,
                    chunks.map((c) => c.text)
                  );
                  const stored = chunks.map((c, i) => ({ ...c, embedding: vecs[i] ?? [] }));
                  await serialize(() => appendChunks(slug, stored));
                  chunksAdded += stored.length;
                  alreadyEmbedded.add(meta.id);
                } catch (e) {
                  embedError = e instanceof Error ? e.message : String(e);
                  embedHint =
                    "Embedding failed — check your Gemini API key and try again.";
                }
              } else {
                alreadyEmbedded.add(meta.id);
              }
            }
          } catch (e) {
            // Unexpected error (transcript I/O, chunking, store write, etc.).
            status = "error";
            embedError = e instanceof Error ? e.message : String(e);
          }

          await serialize(() => {
            const s = loadStore(slug);
            const rec = s.videos.find((v) => v.id === meta.id);
            if (rec) rec.status = status;
            saveStore(slug, s);
          });

          done++;
          if (status === "ok") okCount++;
          else if (status === "no-transcript") noCount++;
          else errCount++;
          const tc =
            status === "error" ? loadTranscript(slug, meta.id) : null;
          send("progress", {
            done,
            total: videos.length,
            current: meta.title,
            status,
            chunksAdded,
            error: embedError ?? (tc?.error ?? undefined),
            hint: embedHint ?? (tc?.hint ?? undefined),
          });
        });

        send("done", {
          total: videos.length,
          ok: okCount,
          noTranscript: noCount,
          error: errCount,
          chunksAdded,
          channelTitle: store.channelTitle,
          slug,
        });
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
