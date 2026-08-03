// Thin wrappers around yt-dlp (invoked as `python -m yt_dlp` to avoid PATH issues).

import { spawn } from "child_process";
import { mkdtemp, readdir, readFile, rm } from "fs/promises";
import { existsSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { parseSubtitles, type Segment } from "./transcript";

export interface VideoMeta {
  id: string;
  title: string;
  /** Duration in seconds, or null when unavailable (flat-playlist metadata). */
  duration: number | null;
  uploadDate?: string; // YYYYMMDD
}

export type TranscriptResult =
  | { ok: true; segments: Segment[] }
  | { ok: false; status: "no-transcript" | "error"; error?: string; hint?: string };

const PYTHON = process.env.PYTHON || "python";
const MODULE = ["-m", "yt_dlp"];

function classifyTranscriptError(stderr: string, code: number, files: string[]) {
  const raw = (stderr || "").trim();
  const lower = raw.toLowerCase();
  if (/sign in to confirm you are not a bot|bot check|captcha|forbidden|login required|access blocked/i.test(lower)) {
    return {
      error: raw || "YouTube blocked transcript access.",
      hint: "This usually means YouTube is requiring a login/cookie challenge. Export browser cookies to data/cookies.txt and retry.",
    };
  }
  if (/no subtitles|no caption|subtitles.*not available|no subs/i.test(lower)) {
    return {
      error: raw || "No captions were available for this video.",
      hint: "The video may not have English subtitles or captions may be disabled.",
    };
  }
  if (code !== 0 && files.length === 0) {
    return {
      error: raw || "yt-dlp failed.",
      hint: "Check that yt-dlp can reach YouTube from this machine.",
    };
  }
  return { error: raw || "Transcript extraction failed.", hint: undefined as string | undefined };
}

/** Extra args to attach a cookies file if one is present (helps with bot checks). */
function cookiesArgs(): string[] {
  const p = process.env.YTDLP_COOKIES || path.join(process.cwd(), "data", "cookies.txt");
  return existsSync(p) ? ["--cookies", p] : [];
}

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function run(args: string[], opts: { timeoutMs?: number } = {}): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(PYTHON, MODULE.concat(args), { windowsHide: true, env: process.env });
    let stdout = "";
    let stderr = "";
    let timer: NodeJS.Timeout | undefined;
    if (opts.timeoutMs) {
      timer = setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs);
    }
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", (e) => {
      if (timer) clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr + String(e) });
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** Whether the `yt-dlp` Python module is importable. */
export async function isYtDlpAvailable(): Promise<boolean> {
  const { code } = await run(["--version"]);
  return code === 0;
}

/**
 * Append /videos to a channel URL so yt-dlp lists ONLY the Videos tab
 * (excludes Shorts). Playlist URLs and URLs already pointing to a specific
 * tab are left untouched.
 */
function videosOnlyUrl(channelUrl: string): string {
  try {
    const u = new URL(channelUrl);
    // Playlist URLs are left as-is.
    if (u.searchParams.get("list")) return channelUrl;
    // Already pointing to a specific tab — don't double up.
    if (/(\/videos|\/shorts|\/streams|\/playlists|\/featured)$/.test(u.pathname))
      return channelUrl;
    // Append /videos to list only the Videos tab (no Shorts).
    u.pathname = u.pathname.replace(/\/$/, "") + "/videos";
    return u.href;
  } catch {
    return channelUrl;
  }
}

/**
 * List every video on a channel (or playlist) URL using --flat-playlist, which
 * only reads metadata — no downloads — so it is fast even for large channels.
 * Channel URLs are rewritten to /videos so Shorts are excluded.
 */
export async function listChannelVideos(
  channelUrl: string,
  opts: { limit?: number } = {}
): Promise<{
  videos: VideoMeta[];
  channelTitle?: string;
  channelId?: string;
  stderr: string;
}> {
  const args = [
    "--no-config",
    "--flat-playlist",
    "--dump-json",
    "--no-warnings",
    "--no-progress",
    ...cookiesArgs(),
  ];
  if (opts.limit && opts.limit > 0) {
    args.push("--playlist-end", String(opts.limit));
  }
  args.push(videosOnlyUrl(channelUrl));

  const { stdout, stderr } = await run(args, { timeoutMs: 6 * 60_000 });

  const videos: VideoMeta[] = [];
  let channelTitle: string | undefined;
  let channelId: string | undefined;
  for (const line of stdout.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || !t.startsWith("{")) continue;
    try {
      const j = JSON.parse(t);
      let id = j.id as string | undefined;
      if (!id && typeof j.url === "string") {
        const m = j.url.match(/[?&]v=([^&]+)/);
        if (m) id = m[1];
      }
      if (!id) continue;
      if (!channelTitle) channelTitle = (j.channel as string) || (j.uploader as string);
      if (!channelId) channelId = (j.channel_id as string) || (j.uploader_id as string);
      videos.push({
        id,
        title: (j.title as string) || id,
        duration: typeof j.duration === "number" ? j.duration : null,
        uploadDate: j.upload_date || j.timestamp,
      });
    } catch {
      // skip non-JSON noise
    }
  }
  return { videos, channelTitle, channelId, stderr };
}

/**
 * Download the best-available English subtitles for a single video and parse
 * them into timestamped segments. No ffmpeg required (we never touch media).
 */
export async function downloadTranscript(videoId: string): Promise<TranscriptResult> {
  const dir = await mkdtemp(path.join(tmpdir(), "ytc-"));
  try {
    const args = [
      "--no-config",
      "--write-auto-sub",
      "--write-sub",
      "--sub-lang", "en,en-US,en-GB",
      "--sub-format", "vtt/srt/best",
      "--skip-download",
      "--no-warnings",
      "--no-progress",
      ...cookiesArgs(),
      "-o", path.join(dir, "%(id)s.%(ext)s"),
      `https://www.youtube.com/watch?v=${videoId}`,
    ];
    const { code, stderr } = await run(args, { timeoutMs: 90_000 });

    const files = await readdir(dir);
    const chosen =
      files.find((f) => f.startsWith(videoId) && /\.vtt$/i.test(f)) ||
      files.find((f) => /\.vtt$/i.test(f)) ||
      files.find((f) => f.startsWith(videoId) && /\.srt$/i.test(f)) ||
      files.find((f) => /\.srt$/i.test(f));

    if (!chosen) {
      const { error, hint } = classifyTranscriptError(stderr, code, files);
      const err = stderr.toLowerCase();
      if (/no subtitles|no caption|subtitles.*not available|no subs/i.test(err)) {
        return { ok: false, status: "no-transcript", error, hint };
      }
      return { ok: false, status: "error", error, hint };
    }

    const content = await readFile(path.join(dir, chosen), "utf8");
    const segments = parseSubtitles(content);
    if (segments.length === 0) {
      return { ok: false, status: "no-transcript", error: "No subtitle segments were found.", hint: undefined };
    }
    return { ok: true, segments };
  } catch (e) {
    return { ok: false, status: "error", error: e instanceof Error ? e.message : String(e) };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
