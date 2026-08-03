import { readdirSync } from "fs";
import path from "path";
import { loadStore, loadTranscript } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Export all successfully-downloaded transcripts for a channel as a single
 * JSON file. Drop it into any AI (ChatGPT, Claude, Gemini, …) and the AI can
 * immediately understand and chat about the entire channel.
 *
 * Query param: ?slug=<channel-slug>
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const slug = (url.searchParams.get("slug") || "").trim();

  if (!slug) {
    return new Response(JSON.stringify({ error: "Missing slug parameter." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Guard against path traversal — slug must be a simple folder name.
  if (!/^[A-Za-z0-9._-]+$/.test(slug)) {
    return new Response(JSON.stringify({ error: "Invalid slug." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const store = loadStore(slug);
  const transcriptsDir = path.join(process.cwd(), "data", slug, "transcripts");

  let files: string[] = [];
  try {
    files = readdirSync(transcriptsDir).filter((f) => f.endsWith(".json"));
  } catch {
    // Directory doesn't exist yet — no transcripts.
  }

  const videos: Array<{
    id: string;
    title: string;
    url: string;
    duration: number | null;
    transcript: string;
  }> = [];

  // Use the store's video list to preserve original listing order and pick up
  // duration metadata; fall back to reading transcripts directly if the store
  // is empty or missing.
  const storeVideos = new Map(store.videos.map((v) => [v.id, v]));

  for (const file of files) {
    const videoId = file.replace(/\.json$/, "");
    const tc = loadTranscript(slug, videoId);
    if (!tc || tc.status !== "ok" || !tc.plainText) continue;
    const meta = storeVideos.get(videoId);
    videos.push({
      id: tc.videoId,
      title: tc.title,
      url: tc.url,
      duration: meta?.duration ?? null,
      transcript: tc.plainText,
    });
  }

  // Sort by store order if available, otherwise by title.
  if (store.videos.length) {
    const order = new Map(store.videos.map((v, i) => [v.id, i]));
    videos.sort((a, b) => {
      const ia = order.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const ib = order.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
  } else {
    videos.sort((a, b) => a.title.localeCompare(b.title));
  }

  const exportData = {
    channel: store.channelTitle || slug,
    channelUrl: store.channelUrl,
    videoCount: videos.length,
    exportedAt: new Date().toISOString(),
    videos,
  };

  const filename = `${slug}-transcripts.json`;

  return new Response(JSON.stringify(exportData, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-cache",
    },
  });
}
