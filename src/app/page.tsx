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
  const [showKey, setShowKey] = useState(false);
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
    const stored = localStorage.getItem("geminiApiKey") || "";
    if (stored) {
      setTimeout(() => {
        if (active) setApiKey(stored);
      }, 0);
    }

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

  const activeChannel = channels.find((c) => c.slug === selected);

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-mono selection:bg-white selection:text-black">
      {/* Header */}
      <header className="border-b-2 border-white px-6 py-5 bg-black">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black uppercase tracking-tight">
              CHANNEL<span className="bg-white text-black px-2 ml-1">BRAIN</span>
            </h1>
            <p className="mt-1 text-xs text-zinc-400 uppercase tracking-wider">
              FULL-CHANNEL YOUTUBE TRANSCRIPT VECTOR RAG ENGINE
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 text-xs font-bold border-2 border-white px-3 py-1 bg-black shadow-[3px_3px_0_0_#fff]">
              <span className="h-2 w-2 bg-white animate-ping" />
              <span>GEMINI 3.6 FLASH</span>
            </div>
            {ytdlp === true && (
              <div className="hidden sm:flex items-center gap-1.5 text-xs font-bold border-2 border-white bg-white text-black px-3 py-1 shadow-[3px_3px_0_0_#fff]">
                <span>YT-DLP READY</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Warning banner */}
      {ytdlp === false && (
        <div className="border-b-2 border-amber-400 bg-amber-950/80 px-6 py-3 font-mono text-xs text-amber-300 font-bold text-center">
          [ALERT] YT-DLP IS NOT INSTALLED. RUN: <code className="bg-white text-black px-2 py-0.5">pip install yt-dlp</code> AND RESTART SERVER.
        </div>
      )}

      {/* Main Dashboard */}
      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-4 sm:py-8 flex-1 grid gap-6 lg:gap-8 lg:grid-cols-[340px_minmax(0,1fr)] items-start overflow-x-hidden">
        {/* Left Sidebar */}
        <div className="space-y-6 w-full min-w-0">
          {/* Step 01 */}
          <section className="neo-card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-mono text-xs font-black uppercase tracking-widest text-zinc-400">
                01 // API KEY
              </h2>
              <span className={`neo-badge px-2 py-0.5 font-mono text-[10px] font-bold ${apiKey ? "bg-white text-black" : "text-zinc-400"}`}>
                {apiKey ? "CONFIGURED" : "MISSING"}
              </span>
            </div>

            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                className="neo-input w-full px-3.5 py-2.5 font-mono text-sm placeholder:text-zinc-600 pr-10"
                placeholder="AIza..."
                value={apiKey}
                onChange={(e) => saveKey(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-3 text-zinc-400 hover:text-white font-bold text-xs"
              >
                {showKey ? "HIDE" : "SHOW"}
              </button>
            </div>
            <p className="mt-2 font-mono text-[11px] text-zinc-500">
              STORED LOCAL IN BROWSER · SENT PER QUERY TO LOCAL SERVER
            </p>
          </section>

          {/* Step 02 */}
          <IngestPanel
            apiKey={apiKey}
            onIngested={(slug) => {
              setSelected(slug);
              refresh();
            }}
          />

          {/* Step 03 */}
          {channels.length > 0 && (
            <section className="neo-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-xs font-black uppercase tracking-widest text-zinc-400">
                  03 // CHANNELS STORE
                </h2>
                <span className="bg-white text-black font-mono font-bold px-2 py-0.5 text-xs">
                  {channels.length} STORED
                </span>
              </div>

              <div>
                <select
                  className="neo-input w-full px-3.5 py-2.5 font-mono text-sm cursor-pointer"
                  value={selected || ""}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  {channels.map((c) => (
                    <option key={c.slug} value={c.slug} className="bg-black text-white">
                      {c.channelTitle || c.slug} ({c.videoCount} vids · {c.chunkCount} chunks)
                    </option>
                  ))}
                </select>
              </div>

              {activeChannel && (
                <div className="border-2 border-white p-3 space-y-2 font-mono text-xs bg-black">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">VIDEOS IN STORE:</span>
                    <span className="font-bold text-white">{activeChannel.videoCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">EMBEDDED CHUNKS:</span>
                    <span className="font-bold text-white">{activeChannel.chunkCount.toLocaleString()}</span>
                  </div>
                </div>
              )}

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
                className="neo-button w-full py-2.5 text-xs tracking-wider disabled:opacity-40"
              >
                EXPORT TRANSCRIPTS (.JSON)
              </button>
            </section>
          )}
        </div>

        {/* Right Main Chat */}
        <div className="min-w-0 w-full overflow-hidden">
          <ChatPanel slug={selected} apiKey={apiKey} />
        </div>
      </main>
    </div>
  );
}
