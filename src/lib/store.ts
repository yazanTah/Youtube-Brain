// Per-channel persistence: transcript cache, chunk store, and cosine search.

import { existsSync, mkdirSync, readFileSync, renameSync, readdirSync, writeFileSync } from "fs";
import path from "path";
import type { Chunk } from "./chunker";
import type { Segment } from "./transcript";

export interface StoredChunk extends Chunk {
  embedding: number[];
}

export interface VideoRecord {
  id: string;
  title: string;
  duration: number | null;
  uploadDate?: string;
  status: "ok" | "no-transcript" | "error" | "pending";
}

export interface Store {
  channelUrl: string;
  channelTitle?: string;
  videos: VideoRecord[];
  chunks: StoredChunk[];
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptCache {
  videoId: string;
  title: string;
  url: string;
  status: "ok" | "no-transcript" | "error";
  error?: string;
  hint?: string;
  segments: Segment[];
  plainText: string;
}

const dataDir = () => path.join(process.cwd(), "data");
const channelDir = (slug: string) => path.join(dataDir(), slug);
const storePath = (slug: string) => path.join(channelDir(slug), "store.json");
const transcriptsDir = (slug: string) => path.join(channelDir(slug), "transcripts");
const transcriptPath = (slug: string, videoId: string) =>
  path.join(transcriptsDir(slug), `${videoId}.json`);

export function ensureChannelDirs(slug: string) {
  mkdirSync(channelDir(slug), { recursive: true });
  mkdirSync(transcriptsDir(slug), { recursive: true });
}

export function loadStore(slug: string): Store {
  try {
    const raw = readFileSync(storePath(slug), "utf8");
    const s = JSON.parse(raw) as Store;
    if (!Array.isArray(s.chunks)) s.chunks = [];
    if (!Array.isArray(s.videos)) s.videos = [];
    return s;
  } catch {
    const now = new Date().toISOString();
    return { channelUrl: "", videos: [], chunks: [], createdAt: now, updatedAt: now };
  }
}

export function saveStore(slug: string, store: Store) {
  store.updatedAt = new Date().toISOString();
  ensureChannelDirs(slug);
  const tmp = storePath(slug) + ".tmp";
  writeFileSync(tmp, JSON.stringify(store));
  renameSync(tmp, storePath(slug));
}

export function loadTranscript(slug: string, videoId: string): TranscriptCache | null {
  try {
    const raw = readFileSync(transcriptPath(slug, videoId), "utf8");
    return JSON.parse(raw) as TranscriptCache;
  } catch {
    return null;
  }
}

export function saveTranscript(slug: string, tc: TranscriptCache) {
  ensureChannelDirs(slug);
  writeFileSync(transcriptPath(slug, tc.videoId), JSON.stringify(tc));
}

/** Set of video ids that already have embedded chunks in the store. */
export function embeddedVideoIds(slug: string): Set<string> {
  const store = loadStore(slug);
  return new Set(store.chunks.map((c) => c.videoId));
}

export function appendChunks(slug: string, newChunks: StoredChunk[]) {
  if (newChunks.length === 0) return;
  const store = loadStore(slug);
  store.chunks.push(...newChunks);
  saveStore(slug, store);
}

export function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-9);
}

/** Brute-force top-K chunks by cosine similarity to a query vector. */
export function topK(queryVec: number[], store: Store, k = 8): StoredChunk[] {
  const scored = store.chunks.map((c) => ({ c, s: cosineSim(queryVec, c.embedding) }));
  scored.sort((x, y) => y.s - x.s);
  return scored.slice(0, k).map((x) => x.c);
}

export interface ChannelSummary {
  slug: string;
  channelUrl: string;
  channelTitle?: string;
  videoCount: number;
  chunkCount: number;
  updatedAt: string;
}

export function listChannels(): ChannelSummary[] {
  const dir = dataDir();
  if (!existsSync(dir)) return [];
  const out: ChannelSummary[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const slug = entry.name;
    if (!existsSync(storePath(slug))) continue;
    try {
      const store = loadStore(slug);
      out.push({
        slug,
        channelUrl: store.channelUrl,
        channelTitle: store.channelTitle,
        videoCount: store.videos.length,
        chunkCount: store.chunks.length,
        updatedAt: store.updatedAt,
      });
    } catch {
      // skip unreadable stores
    }
  }
  return out;
}
