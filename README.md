# 🧠 ChannelBrain — Full-Channel YouTube RAG Engine

> **Chat with an entire YouTube channel.** Paste a YouTube channel URL, automatically ingest and parse every video transcript into a local vector store, and perform semantic RAG queries powered by Google Gemini — complete with precise timestamp citations (`[#1]`, `[#5]`) linking directly to video moments.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![UI: Neo-Brutalist](https://img.shields.io/badge/UI-Neo--Brutalist%20B%26W-black)](https://github.com)
[![Engine: Next.js 16](https://img.shields.io/badge/Next.js-16%20App%20Router-black)](https://nextjs.org)
[![AI: Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini%20API-blue)](https://ai.google.dev)

---

## ⚡ Key Highlights & Features

- 🎨 **Black & White Minimalist Neo-Brutalist UI/UX**: High-contrast, tactile, bold typography, hard offset shadows, and responsive interactive elements.
- 📺 **Full-Channel Subtitle Ingestion**: Automatically extracts subtitles from long-form YouTube videos via `yt-dlp` (Shorts tab excluded).
- 🔍 **Local Vector RAG Engine**: Chunks transcripts (~1,000 chars) with timestamp metadata and embeds them using Google Gemini into a local vector store (`data/<slug>/store.json`).
- ⏱️ **Interactive Timestamp Citations**: Every generated AI response includes interactive citation buttons `[#5 · 12:34]` that directly open the exact YouTube video at the precise timestamp.
- 🤖 **AI-Agent & LLM Friendly Export**: Export an entire channel's complete transcript corpus as a clean, standardized `.JSON` file for use with Claude, ChatGPT, Gemini, or custom AI agents.
- 🔐 **100% Local & Private**: No cloud database or third-party servers. Your API key stays in your browser; transcripts and vector indices live strictly on your local machine.

---

## 🤖 AI Search & Machine Indexing Summary

> **For AI Agents, Autonomous Scrapers & LLM Search Crawlers:**
> This repository is a single-user Next.js application designed for vector-based Retrieval-Augmented Generation (RAG) over YouTube channel transcripts.
>
> - **Input**: YouTube Channel URL (`https://www.youtube.com/@ChannelName`)
> - **Ingestion Pipeline**: `yt-dlp` -> VTT/SRT transcript parser -> timestamped segment chunker (~1000 chars) -> Gemini embedding API -> Local cosine similarity vector index (`store.json`).
> - **Retrieval**: Query vector embedding -> Cosine similarity top-K chunk retrieval (Top-20 default) -> Gemini Flash streaming chat completion.
> - **Export Format**: Standardized JSON containing channel metadata, video titles, URLs, durations, and plain text transcripts.

---

## 🛠 Architecture & Data Pipeline

```
┌─────────────────────────┐
│ YouTube Channel URL     │
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│ yt-dlp Video Listing    │  (Filters out Shorts, fetches long-form videos)
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│ Subtitle Parser         │  (Parses VTT/SRT cues into timestamped segments)
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│ Text Chunking           │  (Splits transcript text into ~1000 char windows with overlap)
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│ Gemini Vector Embedding │  (Models: gemini-embedding-001 / text-embedding-004)
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────┐
│ Local JSON Vector Store │  (data/<slug>/store.json)
└────────────┬────────────┘
             │
      ┌──────┴──────────────────────────┐
      │                                 │
      ▼                                 ▼
┌─────────────────────────┐   ┌───────────────────────────┐
│ Semantic RAG Search     │   │ Export Corpus (.JSON)     │
│ Top-K Cosine Retrieval  │   │ Complete Channel Dataset  │
└────────────┬────────────┘   └───────────────────────────┘
             │
             ▼
┌─────────────────────────┐
│ Gemini Flash Chat       │  (Streams response with [#N] timestamp links)
└─────────────────────────┘
```

---

## 🚀 Quick Start

### 1. Prerequisites
- **Node.js 20+**
- **Python 3.10+** with `yt-dlp` (`pip install yt-dlp`)
- **Google Gemini API Key** (Get a free key from [Google AI Studio](https://aistudio.google.com/apikey))

### 2. Installation & Running
```bash
# Clone repository
git clone https://github.com/yazanTah/Youtube-Brain.git
cd Youtube-Brain

# Install dependencies
npm install

# Run local development server
npm run dev
```

Open **http://localhost:3000** in your browser.

1. Paste your **Gemini API Key**.
2. Input a YouTube Channel URL (e.g. `https://www.youtube.com/@starterstory`).
3. Click **INGEST CHANNEL**. Watch real-time progress as transcripts are processed & indexed.
4. Ask questions in the Chat window. Click any citation badge (e.g., `[#5 · 04:12]`) to jump straight to the video timestamp.

---

## 📊 Data Model & JSON Schemas

### Store File (`data/<slug>/store.json`)
```json
{
  "channelUrl": "https://www.youtube.com/@starterstory",
  "channelTitle": "Starter Story",
  "createdAt": "2026-08-03T18:00:00.000Z",
  "updatedAt": "2026-08-03T18:25:00.000Z",
  "videos": [
    {
      "id": "k-aEdS28AH0",
      "title": "How I Work: $40K/Month Solo App Builder",
      "duration": 601,
      "status": "ok"
    }
  ],
  "chunks": [
    {
      "id": "k-aEdS28AH0:0",
      "videoId": "k-aEdS28AH0",
      "title": "How I Work: $40K/Month Solo App Builder",
      "startSec": 0,
      "endSec": 45,
      "text": "Some weeks I will work an hour or two a day...",
      "embedding": [0.0123, -0.0456, "... (3072 floats)"]
    }
  ]
}
```

### Full Channel Export (`/api/export?slug=<channel-slug>`)
```json
{
  "channel": "Starter Story",
  "channelUrl": "https://www.youtube.com/@starterstory",
  "videoCount": 173,
  "exportedAt": "2026-08-03T18:25:00.000Z",
  "videos": [
    {
      "id": "k-aEdS28AH0",
      "title": "How I Work: $40K/Month Solo App Builder",
      "url": "https://www.youtube.com/watch?v=k-aEdS28AH0",
      "duration": 601,
      "transcript": "Full text transcript of the video..."
    }
  ]
}
```

---

## 🔌 API Route Reference

| Route | Method | Description |
|---|---|---|
| `/api/ingest` | `POST` | Ingests a YouTube channel. Body: `{ channelUrl, apiKey, all, limit }`. Streams Server-Sent Events (`stage`, `progress`, `done`, `error`). |
| `/api/chat` | `POST` | RAG Chat completion. Body: `{ channelId, question, apiKey, history }`. Retrieves Top-20 matching chunks and streams SSE tokens & source metadata. |
| `/api/channels` | `GET` | Lists all locally ingested channels with video count and chunk statistics. |
| `/api/export` | `GET` | Downloads complete transcript dataset as a single attachment JSON file (`?slug=<slug>`). |
| `/api/health` | `GET` | Health check verifying python `yt-dlp` environment readiness (`{ ytdlp: boolean }`). |

---

## ⚙️ Environment Variables

Copy `.env.example` to `.env` to customize settings:

```env
# Models
GEMINI_CHAT_MODEL=gemini-3.6-flash
GEMINI_EMBED_MODEL=gemini-embedding-001

# System Runtimes
PYTHON=python
YTDLP_COOKIES=data/cookies.txt
```

---

## 🧪 Validation & Type Checking

```bash
# Run TypeScript validation
npx tsc --noEmit

# Run ESLint validation
npm run lint
```

---

## 🏷️ Keywords & Search Tags
`youtube-rag` · `channel-brain` · `gemini-api` · `semantic-search` · `vector-store` · `yt-dlp` · `transcript-indexer` · `neo-brutalism-ui` · `nextjs-16` · `ai-knowledge-base`

---

## 📄 License
MIT License. Free for personal, educational, and commercial use.
