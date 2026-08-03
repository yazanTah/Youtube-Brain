# AGENTS.md — Guide for AI coding agents

This file helps AI agents (and human developers) understand, navigate, and safely modify this project. Read it before making changes.

## Project at a glance

**ChannelBrain** is a local, single-user Next.js app that lets a user **chat with an entire YouTube channel**. It:

1. Uses **yt-dlp** to list a channel's videos and download English subtitles.
2. Parses subtitles into timestamped segments, then **chunks** them.
3. Embeds chunks with **Google Gemini** (`gemini-embedding-001`) into a **local JSON vector store**.
4. When asked a question, embeds the query (`RETRIEVAL_QUERY`), retrieves top chunks by **cosine similarity**, and streams a Gemini answer with source citations.
5. Can **export** all transcripts as a single JSON file for use with any external AI.

There is **no database** — persistence is plain JSON files under `data/`. There is **no authentication** — the user's Gemini API key is pasted in the browser and sent to the local server per request (never stored server-side).

## Environment & setup

Requirements:
- **Node.js 20+**
- **Python + yt-dlp** (`pip install yt-dlp`; the app invokes it as `python -m yt_dlp`)
- A **Gemini API key** (user-provided, not required to run/dev)

Commands (run from repo root):
- `npm install` — install dependencies
- `npm run dev` — start the dev server on http://localhost:3000
- `npm run build` — production build
- `npm run lint` — run ESLint
- `npx tsc --noEmit` — TypeScript type-check (fast, preferred for validation)

> **Note:** the machine's `python` currently resolves to Python 3.10, which yt-dlp warns is deprecated. Prefer a Python 3.11+ interpreter via the `PYTHON` env var if you change anything touching yt-dlp.

## Architecture & key files

Everything lives under `src/`:

- `src/app/page.tsx` — the single-page UI (API key input, channel selector, panels).
- `src/app/api/ingest/route.ts` — **POST**; streams SSE. Lists videos → downloads/caches transcripts → chunks → embeds → appends to store. Validates the Gemini key up front via `verifyApiKey`.
- `src/app/api/chat/route.ts` — **POST**; embeds the question, retrieves top-K, streams a Gemini answer (SSE `sources` + `token`).
- `src/app/api/channels/route.ts` — **GET**; lists ingested channels.
- `src/app/api/export/route.ts` — **GET**; returns all transcripts as a downloadable JSON attachment.
- `src/app/api/health/route.ts` — **GET**; reports yt-dlp availability.
- `src/components/IngestPanel.tsx` — ingest form (channel URL, "All videos" default on, optional limit).
- `src/components/ChatPanel.tsx` — Q&A chat + clickable source chips.
- `src/lib/ytdlp.ts` — spawns yt-dlp; `listChannelVideos` (rewrites URLs to `/videos` to exclude Shorts) and `downloadTranscript`.
- `src/lib/transcript.ts` — parses VTT/SRT into `Segment[] {start,end,text}`.
- `src/lib/chunker.ts` — splits segments into ~1000-char retrieval chunks with overlap.
- `src/lib/gemini.ts` — Gemini client; `EMBED_MODEL` (default `gemini-embedding-001`) and `CHAT_MODEL` (default `gemini-3.6-flash`); embedding uses `taskType` (`RETRIEVAL_DOCUMENT` for chunks, `RETRIEVAL_QUERY` for queries); `verifyApiKey` pre-flight check; `streamChat` generator.
- `src/lib/store.ts` — JSON persistence: `loadStore/saveStore`, transcript cache, `embeddedVideoIds`, `appendChunks`, `cosineSim`, `topK`, `listChannels`.
- `src/lib/sse.ts`, `src/lib/pool.ts`, `src/lib/youtube.ts` — helpers (SSE encode/parse, bounded-concurrency pool, URL normalization/timestamps).

`data/` (gitignored) holds per-channel folders: `<slug>/store.json` and `<slug>/transcripts/<videoId>.json`.

## Data model

**Transcript cache file** (`transcripts/<videoId>.json`):
```ts
{
  videoId: string; title: string; url: string;
  status: "ok" | "no-transcript" | "error";
  error?: string; hint?: string;
  segments: { start: number; end: number; text: string }[];
  plainText: string; // all segment text joined (used for export)
}
```

**Store** (`store.json`): `{ channelUrl, channelTitle?, videos: VideoRecord[], chunks: StoredChunk[], createdAt, updatedAt }`.

Where `VideoRecord.status` ∈ `"ok" | "no-transcript" | "error" | "pending"`, and `StoredChunk = Chunk & { embedding: number[] }`.

## Conventions & gotchas

- **TypeScript strict.** After editing, always run `npx tsc --noEmit`; it must pass with zero errors.
- **Server routes are Node runtime** (`runtime = "nodejs"`); they may use `fs`, `child_process`, etc. Client components (marked `"use client"`) must not import Node APIs.
- **SSE protocol:** the server sends `event: <name>\ndata: <json>\n\n` blocks. The client parses these with `parseSSE`. `ingest` events: `stage`, `progress`, `done`, `error`. `chat` events: `sources`, `token`, `done`, `error`.
- **Never swallow errors silently.** When handling transcript/embedding failures, capture and surface the real error message (see `ingest/route.ts` — embedding failures must not overwrite a good transcript's `ok` status).
- **Gemini model names change.** The defaults (`gemini-embedding-001`, `gemini-3.6-flash`) are current but Google retires models. If a user reports `404 NOT_FOUND`, the model name is stale — update the default or point them to the env override and Google's models list.
- **Shorts are intentionally excluded.** `listChannelVideos` rewrites channel URLs to `/videos`. Don't remove this unless exclusions are desired.
- **The API key is client-side only** (browser localStorage, sent per request). Never persist it server-side or log it.

## Testing / validation checklist

1. `npx tsc --noEmit` → zero errors.
2. `npm run lint` → no new warnings.
3. If you changed yt-dlp behavior: verify with a real channel URL that the listing excludes Shorts and returns expected videos.
4. If you changed `data/` handling, make sure `.gitignore` still excludes `/data/`.

## Config reference

| Env var | Default | Purpose |
|---|---|---|
| `GEMINI_CHAT_MODEL` | `gemini-3.6-flash` | Chat model |
| `GEMINI_EMBED_MODEL` | `gemini-embedding-001` | Embedding model |
| `PYTHON` | `python` | Python interpreter for yt-dlp |
| `YTDLP_COOKIES` | `data/cookies.txt` | yt-dlp cookies (bot-check bypass) |

