# 🧠 ChannelBrain

**Chat with an entire YouTube channel.** Paste a channel URL, ingest every video's transcript into a semantic index, then ask an AI anything about the whole channel — with answers that cite the exact video and timestamp. You can also export every transcript as a single JSON file to use with any other AI.

> Built with Next.js, yt-dlp, and Google Gemini. No external database, no complex setup — everything runs locally.

---

## ✨ Features

- **Ingest any channel** — yt-dlp lists every long-form video (Shorts are automatically excluded) and downloads English subtitles (manual & auto-generated).
- **Semantic Q&A** — Ask questions in natural language. The app embeds every transcript chunk, retrieves the most relevant ones by *meaning* (RAG), and Gemini answers with citations to the exact video + timestamp.
- **Streaming answers** — Responses stream token-by-token, with clickable source chips linking to the referenced video at the cited moment.
- **Export for any AI** — One click downloads all transcripts as a single `.json` file you can drop into ChatGPT, Claude, Gemini, or any other AI to chat about the entire channel.
- **Local & private** — Your Gemini API key stays in your browser; transcripts and the vector index live only on your machine.
- **Cheap re-runs** — Transcripts and embeddings are cached, so refreshing picks up only new videos.

---

## 🚀 Quick start

### Prerequisites

| Requirement | Notes |
|---|---|
| **Node.js 20+** | Runtime for the Next.js app |
| **Python + yt-dlp** | Installed via `pip install yt-dlp`. The app runs it as `python -m yt_dlp`, so it works even if the `yt-dlp` launcher isn't on your PATH. |
| **A Gemini API key** | Free at [Google AI Studio](https://aistudio.google.com/apikey) |

### Setup & run

```bash
npm install
npm run dev
```

Open **http://localhost:3000**, then:

1. Paste your **Gemini API key** (stored only in your browser).
2. Paste a **channel URL** such as `https://www.youtube.com/@SomeChannel`.
3. Click **Ingest channel**. Progress streams live.
4. Ask questions in the chat panel — answers cite source videos + timestamps.
5. (Optional) Click **Export transcripts (JSON)** to download the whole channel for use with any AI.

---

## 🧠 How it works

```
[Channel URL] ──▶ yt-dlp ──▶ list all videos (Videos tab only, no Shorts)
                    │
                    ▼
            yt-dlp downloads subtitles for each video
                    │
                    ▼
        Transcript parsed & split into ~1000-char chunks
                    │  (each tagged with title, URL, time range)
                    ▼
        Gemini embeds chunks (gemini-embedding-001) ──▶ local vector store
                    │
   ┌────────────────┴─────────────────┐
   │                                  │
   ▼                                  ▼
[Export JSON]                 [You ask a question]
  all transcripts                │
  for any AI                     ▼
                            Query embedded (RETRIEVAL_QUERY)
                                 │
                                 ▼
                    Top chunks matched by cosine similarity
                                 │
                                 ▼
                    Gemini answers + cites sources [#1] @ timestamp
```

This is a **Retrieval-Augmented Generation (RAG)** system: embeddings let the app find the right content by *meaning*, not just keywords, so it works even when you phrase a question differently than the video does.

---

## ⚙️ Configuration

All settings are optional environment variables (`.env` or the shell). No `.env` is required to run.

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_CHAT_MODEL` | `gemini-3.6-flash` | Chat model used to answer questions. |
| `GEMINI_EMBED_MODEL` | `gemini-embedding-001` | Embedding model used to index chunks & queries. |
| `PYTHON` | `python` | Python interpreter used to run yt-dlp. |
| `YTDLP_COOKIES` | `data/cookies.txt` (if present) | yt-dlp cookies file to bypass YouTube bot checks. |

Copy `.env.example` → `.env` to override any of these.

> ⚠️ **Model names change.** Google periodically retires old Gemini models. If you see a `404 NOT_FOUND` for a model, update the defaults above to a currently-available model from [Google's models list](https://ai.google.dev/gemini-api/docs/models).

---

## 📦 Data storage

Everything is stored locally under `data/` (gitignored):

```
data/
└── <channel-slug>/            # derived from the URL, e.g. _starterstory
    ├── store.json             # channel metadata + video list + vector index
    └── transcripts/
        ├── <videoId>.json     # one file per video
        └── ...
```

Each transcript file stores:

| Field | Description |
|---|---|
| `videoId`, `title`, `url` | Source metadata |
| `status` | `ok` / `no-transcript` / `error` |
| `segments` | Timestamped text cues `[{ start, end, text }]` (used for chunking) |
| `plainText` | The full transcript as plain text (used for export) |
| `error`, `hint` | Failure details when status isn't `ok` |


---

## 🔌 API

All endpoints are local App Router routes under `/api`.

| Endpoint | Method | Description |
|---|---|---|
| `/api/ingest` | POST | Ingest a channel. Body: `{ channelUrl, apiKey, all, limit }`. Streams SSE `stage`, `progress`, `done`, `error` events. |
| `/api/chat` | POST | Answer a question. Body: `{ channelId, question, apiKey, history }`. Streams SSE `sources`, `token`, `done`, `error`. |
| `/api/channels` | GET | List all ingested channels `[{ slug, channelTitle, videoCount, chunkCount, updatedAt }]`. |
| `/api/export?slug=<channel-slug>` | GET | Download all transcripts as a single JSON file (attachment). |
| `/api/health` | GET | Reports whether yt-dlp is available `{ ytdlp: boolean }`. |

### Export JSON shape

```json
{
  "channel": "Starter Story",
  "channelUrl": "https://www.youtube.com/@starterstory",
  "videoCount": 2,
  "exportedAt": "2026-08-03T12:00:00.000Z",
  "videos": [
    {
      "id": "k-aEdS28AH0",
      "title": "How I Work: $40K/Month Solo App Builder",
      "url": "https://www.youtube.com/watch?v=k-aEdS28AH0",
      "duration": 601,
      "transcript": "Some weeks I will work an hour or two a day..."
    }
  ]
}
```

---

## 🔧 Troubleshooting

**"Sign in to confirm you're not a bot" on many videos**
YouTube intermittently blocks transcript/scraping access by IP. Export your browser cookies to `data/cookies.txt` in [yt-dlp format](https://github.com/yt-dlp/yt-dlp/wiki/FAQ#how-do-i-pass-cookies-to-yt-dlp), or set `YTDLP_COOKIES`. The app picks them up automatically and retries.

**`404 NOT_FOUND` for a Gemini model**
Google has retired older model names (e.g. `text-embedding-004`, `gemini-2.0-flash`). Change `GEMINI_EMBED_MODEL` / `GEMINI_CHAT_MODEL` to current models from [Google's models list](https://ai.google.dev/gemini-api/docs/models).

**Ingestion takes a long time**
Large channels = lots of network + embedding calls. Progress streams live; transcript/embedding caches make re-runs cheap. Free-tier Gemini rate limits are handled with batching + automatic retries.

---

## 🛠 Tech stack

- **Next.js 16** (App Router) + **React 19** + **Tailwind v4**
- **yt-dlp** — channel listing + subtitle download (no API key)
- **Google Gemini** (`@google/genai`) — embeddings + streaming chat
- **Local JSON vector store** with brute-force cosine similarity (no external DB)

---

## 📁 Project layout

```
src/
  app/
    page.tsx             # main UI
    api/
      ingest/route.ts    # SSE: list videos + download transcripts + embed
      chat/route.ts      # SSE: retrieve chunks + stream answer
      channels/route.ts  # list ingested channels
      export/route.ts    # download all transcripts as one JSON file
      health/route.ts    # yt-dlp availability
  components/
    IngestPanel.tsx      # channel URL + ingest controls
    ChatPanel.tsx        # Q&A chat + source chips
  lib/
    ytdlp.ts             # yt-dlp wrappers (list, transcript download)
    transcript.ts        # VTT/SRT parsing → timestamped segments
    chunker.ts           # segments → retrieval chunks with overlap
    gemini.ts            # Gemini embeddings + streaming chat
    store.ts             # per-channel persistence + cosine search
    sse.ts               # SSE encode/parse helpers
    pool.ts              # bounded-concurrency worker
    youtube.ts           # URL normalization + timestamp helpers
data/                    # (gitignored) per-channel transcripts + store.json
```

---

## ⚠️ Limitations

- Local single-user app (no auth / multi-tenancy).
- Transcripts are the **only** source of truth — no audio or visual analysis.
- YouTube bot checks can intermittently block subtitle access (use cookies to mitigate).
- The local folder name derives from the channel URL, so two different URL forms for the same channel create two folders.

---

## 🤝 Contributing

PRs are welcome! Run `npx tsc --noEmit` and `npm run lint` before submitting, and keep changes focused. See **AGENTS.md** for a developer/agent-friendly overview of the codebase.

---

## 📄 License

Project scaffold by the Next.js team; app logic provided for educational and personal use. Add a `LICENSE` file if you plan to distribute.

