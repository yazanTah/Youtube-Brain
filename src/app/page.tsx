"use client";

import { useEffect, useState } from "react";
import IngestPanel from "@/components/IngestPanel";
import ChatPanel from "@/components/ChatPanel";

interface ChannelSummary {
  slug: string;
  channelUrl: string;
  channelTitle?: string;
  videoCount: number;
  chunkCount: number;
  updatedAt: string;
}

export default function Home() {
  const [apiKey, setApiKey] = useState("");
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [ytdlp, setYtdlp] = useState<boolean | null>(null);

  async function refresh() {
    try {
      const r = await fetch("/api/channels");
      const j = (await r.json()) as { channels?: ChannelSummary[] };
      const list = j.channels || [];
      setChannels(list);
      setSelected((cur) =>
        cur && list.some((c) => c.slug === cur) ? cur : (list[0]?.slug ?? null)
      );
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    setApiKey(localStorage.getItem("geminiApiKey") || "");
    refresh();
    fetch("/api/health")
      .then((r) => r.json())
      .then((j: { ytdlp?: boolean }) => setYtdlp(!!j.ytdlp))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function saveKey(v: string) {
    setApiKey(v);
    localStorage.setItem("geminiApiKey", v);
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800 px-6 py-5">
        <h1 className="text-xl font-semibold">ChannelBrain</h1>
        <p className="text-sm text-zinc-400">
          Paste a YouTube channel, ingest every transcript, then chat with the whole channel.
        </p>
      </header>

      {ytdlp === false && (
        <div className="border-b border-amber-800 bg-amber-950/50 px-6 py-2 text-xs text-amber-300">
          yt-dlp is not installed. Run <code className="rounded bg-amber-900/40 px-1">pip install yt-dlp</code>, then
          restart the dev server.
        </div>
      )}

      <main className="mx-auto grid max-w-5xl gap-6 px-6 py-6 lg:grid-cols-[minmax(0,360px)_1fr]">
        <div className="space-y-4">
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <label className="mb-1 block text-xs font-medium text-zinc-400">
              Gemini API key (from Google AI Studio)
            </label>
            <input
              type="password"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
              placeholder="AIza…"
              value={apiKey}
              onChange={(e) => saveKey(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-zinc-600">
              Stored only in your browser; sent to the local server per request.
            </p>
          </section>

          <IngestPanel
            apiKey={apiKey}
            onIngested={(slug) => {
              setSelected(slug);
              refresh();
            }}
          />

          {channels.length > 0 && (
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              <label className="mb-1 block text-xs font-medium text-zinc-400">Channels</label>
              <select
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                value={selected || ""}
                onChange={(e) => setSelected(e.target.value)}
              >
                {channels.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.channelTitle || c.slug} · {c.videoCount} videos · {c.chunkCount} chunks
                  </option>
                ))}
              </select>
              <button
                onClick={() => {
                  if (!selected) return;
                  const a = document.createElement("a");
                  a.href = `/api/export?slug=${encodeURIComponent(selected)}`;
                  a.download = `${selected}-transcripts.json`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                }}
                disabled={!selected}
                className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Export transcripts (JSON)
              </button>
            </section>
          )}
        </div>

        <ChatPanel slug={selected} apiKey={apiKey} />
      </main>
    </div>
  );
}
