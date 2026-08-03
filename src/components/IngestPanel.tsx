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
          const d = data as Record<string, any>;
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
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <h2 className="mb-3 text-sm font-semibold text-zinc-200">1. Ingest a channel</h2>
      <input
        className="mb-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
        placeholder="https://www.youtube.com/@SomeChannel"
        value={channelUrl}
        onChange={(e) => setChannelUrl(e.target.value)}
        disabled={busy}
      />
      <div className="mb-3 flex items-center gap-3 text-xs text-zinc-400">
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} disabled={busy} />
          All videos
        </label>
        {!all && (
          <label className="flex items-center gap-1">
            limit
            <input
              type="number"
              min={1}
              className="w-20 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
              placeholder="200"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              disabled={busy}
            />
          </label>
        )}
      </div>
      <button
        onClick={ingest}
        disabled={busy || !channelUrl || !apiKey}
        className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Ingesting…" : "Ingest channel"}
      </button>

      {busy && progress && (
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-xs text-zinc-400">
            <span>{stage === "listing" ? "Listing videos…" : `${progress.done}/${progress.total}`}</span>
            <span>{pct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded bg-zinc-800">
            <div className="h-full bg-indigo-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          {progress.current && (
            <p className="mt-1 truncate text-xs text-zinc-500" title={progress.current}>
              {progress.current}
            </p>
          )}
          {(progress.error || progress.hint) && (
            <p className="mt-2 text-xs text-amber-300" title={progress.hint || progress.error}>
              {progress.error || progress.hint}
            </p>
          )}
          <p className="mt-1 text-xs text-zinc-600">{progress.chunksAdded} chunks indexed</p>
        </div>
      )}

      {result && (
        <div className="mt-3 rounded-lg border border-emerald-800 bg-emerald-950/40 p-3 text-xs text-emerald-300">
          Done: {result.ok} with transcripts · {result.noTranscript} without · {result.error} errors · {result.chunksAdded} chunks indexed.
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-lg border border-red-800 bg-red-950/40 p-3 text-xs text-red-300">{error}</div>
      )}
    </section>
  );
}
