"use client";

import { useState } from "react";
import { parseSSE } from "@/lib/sse";

interface Progress {
  done: number;
  total: number;
  current: string;
  status: string;
  chunksAdded: number;
  error?: string;
  hint?: string;
}

export default function IngestPanel({
  apiKey,
  onIngested,
}: {
  apiKey: string;
  onIngested: (slug: string) => void;
}) {
  const [channelUrl, setChannelUrl] = useState("");
  const [all, setAll] = useState(true);
  const [limit, setLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<Record<string, number | string> | null>(null);
  const [error, setError] = useState("");

  async function ingest() {
    setError("");
    setResult(null);
    setProgress(null);
    setStage("listing");
    setBusy(true);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelUrl,
          apiKey,
          all,
          limit: limit ? Number(limit) : undefined,
        }),
      });
      if (!res.ok || !res.body) throw new Error("Request failed");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let slug = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const events = buf.split("\n\n");
        buf = events.pop() || "";
        for (const raw of events) {
          const { event, data } = parseSSE(raw);
          const d = data as Record<string, unknown>;
          if (event === "stage") {
            if (String(d.stage || "") === "ingesting") setStage("ingesting");
            else setStage("listing");
          } else if (event === "progress") {
            setProgress({
              done: Number(d.done) || 0,
              total: Number(d.total) || 0,
              current: String(d.current || ""),
              status: String(d.status || ""),
              chunksAdded: Number(d.chunksAdded) || 0,
              error: d.error ? String(d.error) : undefined,
              hint: d.hint ? String(d.hint) : undefined,
            });
          } else if (event === "done") {
            setResult(d as Record<string, number | string>);
            if (d.slug) slug = String(d.slug);
            if (slug) onIngested(slug);
          } else if (event === "error") {
            setError(String(d.message || "Unknown error"));
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setStage("");
    }
  }

  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <section className="neo-card p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-mono text-xs font-black uppercase tracking-widest text-zinc-400">
          02 // INGEST CHANNEL
        </h2>
        <span className="neo-badge px-2 py-0.5 font-mono text-[10px] font-bold">
          YT-DLP
        </span>
      </div>

      <div className="space-y-4">
        <input
          type="url"
          className="neo-input w-full px-3.5 py-2.5 font-mono text-sm placeholder:text-zinc-600"
          placeholder="https://www.youtube.com/@StarterStory"
          value={channelUrl}
          onChange={(e) => setChannelUrl(e.target.value)}
          disabled={busy}
        />

        <div className="flex items-center justify-between font-mono text-xs text-white">
          <label className="flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={all}
              onChange={(e) => setAll(e.target.checked)}
              disabled={busy}
              className="h-4 w-4 cursor-pointer appearance-none border-2 border-white bg-black checked:bg-white"
            />
            <span className="font-bold">ALL VIDEOS</span>
          </label>

          {!all && (
            <div className="flex items-center gap-2">
              <span className="text-zinc-400 font-bold">LIMIT:</span>
              <input
                type="number"
                min={1}
                className="neo-input w-20 px-2 py-1 font-mono text-xs"
                placeholder="200"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                disabled={busy}
              />
            </div>
          )}
        </div>

        <button
          onClick={ingest}
          disabled={busy || !channelUrl || !apiKey}
          className="neo-button w-full py-3 text-sm tracking-wider disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? (
            <span className="flex items-center justify-center gap-2">
              <span className="animate-spin text-black font-bold">{"///"}</span>
              INGESTING CHANNEL...
            </span>
          ) : (
            "INGEST CHANNEL"
          )}
        </button>
      </div>

      {busy && progress && (
        <div className="mt-5 space-y-2 border-t-2 border-white pt-4">
          <div className="flex justify-between items-center font-mono text-xs">
            <span className="font-bold">
              {stage === "listing"
                ? "LISTING VIDEOS..."
                : `PROCESSING: ${progress.done}/${progress.total}`}
            </span>
            <span className="bg-white text-black px-1.5 py-0.5 font-bold">{pct}%</span>
          </div>

          <div className="h-5 w-full border-2 border-white bg-black p-0.5">
            <div
              className="h-full bg-white transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>

          {progress.current && (
            <p className="truncate font-mono text-xs text-zinc-400" title={progress.current}>
              &gt; {progress.current}
            </p>
          )}

          {(progress.error || progress.hint) && (
            <div className="border-2 border-amber-400 bg-amber-950/50 p-2 font-mono text-xs text-amber-300">
              [WARNING] {progress.error || progress.hint}
            </div>
          )}

          <div className="font-mono text-xs text-zinc-400 pt-1">
            INDEXED CHUNKS: <span className="font-bold text-white">{progress.chunksAdded}</span>
          </div>
        </div>
      )}

      {result && (
        <div className="mt-4 border-2 border-white bg-white p-3 font-mono text-xs text-black font-bold">
          [SUCCESS] INGESTION COMPLETE: {result.ok} VIDEOS OK · {result.chunksAdded} CHUNKS INDEXED
        </div>
      )}

      {error && (
        <div className="mt-4 border-2 border-red-500 bg-red-950/60 p-3 font-mono text-xs text-red-300">
          [ERROR] {error}
        </div>
      )}
    </section>
  );
}
