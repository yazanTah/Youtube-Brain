// Helpers for working with YouTube URLs and timestamps.

/** Format a number of seconds as a human-friendly timestamp, e.g. 4:12 or 1:02:03. */
export function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }
  return `${m}:${String(sec).padStart(2, "0")}`;
}

/** Build a YouTube watch URL for a video id, optionally jumping to a start time. */
export function videoUrl(id: string, startSeconds?: number): string {
  const base = `https://www.youtube.com/watch?v=${id}`;
  if (typeof startSeconds === "number" && startSeconds >= 0) {
    return `${base}&t=${Math.floor(startSeconds)}s`;
  }
  return base;
}

export interface NormalizedChannel {
  /** The fully-qualified, normalized URL to pass to yt-dlp. */
  url: string;
  /** A filesystem-safe slug used as the local data folder name. */
  slug: string;
}

/**
 * Normalize a user-supplied channel/playlist URL.
 *
 * yt-dlp accepts most YouTube URL shapes directly (/@handle, /channel/UC...,
 * /c/Name, /user/Name, /playlist?list=...), so we mostly pass the URL through.
 * We derive a stable, filesystem-safe slug from the URL path so re-ingests of
 * the same URL land in the same folder.
 */
export function normalizeChannelUrl(input: string): NormalizedChannel {
  let u = (input || "").trim();
  if (!u) throw new Error("Channel URL is required.");
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;

  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    throw new Error("That doesn't look like a valid URL.");
  }

  const host = parsed.hostname.replace(/^www\./i, "");
  if (!/(^|\.)youtube\.com$|youtu\.be$/i.test(host)) {
    throw new Error("The URL must point to youtube.com.");
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  let slug = segments.length ? segments.join("_") : host.replace(/\./g, "_");
  if (parsed.search && parsed.searchParams.get("list")) {
    slug = "playlist_" + parsed.searchParams.get("list");
  } else if (parsed.search) {
    slug += "_" + parsed.search.slice(1);
  }
  slug = (slug || "channel").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 90);

  return { url: parsed.href, slug };
}
