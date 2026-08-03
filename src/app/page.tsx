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
  const [apiKey, setApiKey] = useState(() =>
    typeof window !== "undefined" ? localStorage.getItem("geminiApiKey") || "" : ""
  );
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
    let active = true;
    fetch("/api/channels")
      .then((r) => r.json())
      .then((j: { channels?: ChannelSummary[] }) => {
        if (!active) return;
        const list = j.channels || [];
        setChannels(list);
        setSelected((cur) =>
          cur && list.some((c) => c.slug === cur) ? cur : (list[0]?.slug ?? null)
        );
      })
      .catch(() => {});

    fetch("/api/health")
      .then((r) => r.json())
      .then((j: { ytdlp?: boolean }) => {
        if (active) setYtdlp(!!j.ytdlp);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  function saveKey(v: string) {
    setApiKey(v);
    localStorage.setItem("geminiApiKey", v);
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="border-b-2 border-white px-6 py-5">
        <h1 className="font-mono text-2xl font-black uppercase tracking-tight">
          Channel<span className="bg-white text-black px-1">Brain</span>
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Ingest a YouTube channel. Chat with everything it has ever said.
        </p>
      </header>

      {ytdlp === false && (
        <div className="brut-card mx-5 mt-4 border-amber-400 px-4 py-2 text-xs text-amber-300" style={{ boxShadow: "6px 6px 0 0 #fbbf24" }}>
          yt-dlp is not installed. Run <code className="bg-white text-black px-1">pip install yt-dlp</code>, then
          restart the dev server.
        </div>
      )}

      <main className="mx-auto grid max-w-6xl gap-8 px-5 py-8 lg:grid-cols-[minmax(0,380px)_1fr]">
        <div className="space-y-6">
          <section className="brut-card p-5">
            <h2 className="mb-3 font-mono text-xs font-bold uppercase tracking-widest text-zinc-400">
              01 · API key
            </h2>
            <input
              type="password"
              className="w-full border-2 border-white bg-transparent px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:shadow-[4px_4px_0_0_#fff] focus:outline-none"
              placeholder="AIza…"
              value={apiKey}
              onChange={(e) => saveKey(e.target.value)}
            />
            <p className="mt-2 text-[11px] text-zinc-500">
              Stored only in your browser · sent to the local server per request.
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
            <section className="brut-card p-5">
              <h2 className="mb-3 font-mono text-xs font-bold uppercase tracking-widest text-zinc-400">
                03 · Channels
              </h2>
              <select
                className="w-full border-2 border-white bg-black px-3 py-2 text-sm text-white focus:outline-none"
                value={selected || ""}
                onChange={(e) => setSelected(e.target.value)}
              >
                {channels.map((c) => (
                  <option key={c.slug} value={c.slug} className="bg-black">
                    {c.channelTitle || c.slug} · {c.videoCount} vids · {c.chunkCount} chunks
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
                className="brut-press mt-3 w-full border-2 border-white bg-white px-4 py-2 text-sm font-bold uppercase tracking-wide text-black shadow-[5px_5px_0_0_#fff] transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ⬇ Export transcripts
              </button>
            </section>
          )}
        </div>

        <ChatPanel slug={selected} apiKey={apiKey} />
      </main>
    </div>
  );
}
