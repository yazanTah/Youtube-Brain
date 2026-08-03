"use client";

import { useEffect, useRef, useState } from "react";
import { parseSSE } from "@/lib/sse";

interface Msg {
  role: "user" | "model";
  content: string;
}
interface Source {
  index: number;
  title: string;
  url: string;
  stamp: string;
}

export default function ChatPanel({ slug, apiKey }: { slug: string | null; apiKey: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function ask() {
    if (!slug || !input.trim() || busy) return;
    const question = input.trim();
    setInput("");
    setError("");
    setSources([]);
    setBusy(true);
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, { role: "user", content: question }, { role: "model", content: "" }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: slug, question, apiKey, history }),
      });
      if (!res.ok || !res.body) throw new Error("Request failed");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const events = buf.split("\n\n");
        buf = events.pop() || "";
        for (const raw of events) {
          const { event, data } = parseSSE(raw);
          const d = data as Record<string, any>;
          if (event === "sources") {
            setSources((d.sources as Source[]) || []);
          } else if (event === "token") {
            const text = String(d.text || "");
            setMessages((m) => {
              const copy = m.slice();
              const last = copy[copy.length - 1];
              copy[copy.length - 1] = { ...last, content: last.content + text };
              return copy;
            });
          } else if (event === "error") {
            setError(String(d.message || "Unknown error"));
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col rounded-xl border border-zinc-800 bg-zinc-900/60">
      <div className="border-b border-zinc-800 px-4 py-3 text-sm font-semibold text-zinc-200">
        2. Ask anything{slug ? "" : " — ingest a channel first"}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4" style={{ minHeight: 320, maxHeight: "50vh" }}>
        {messages.length === 0 && (
          <p className="text-sm text-zinc-500">
            Ask about the channel&apos;s videos. Answers cite the source video and timestamp.
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-right" : ""}>
            <div
              className={
                "inline-block max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm " +
                (m.role === "user" ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-100")
              }
            >
              {m.content || (m.role === "model" && busy ? "…" : "")}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {sources.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-zinc-800 px-4 py-2">
          {sources.map((s) => (
            <a
              key={s.index}
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1 text-xs text-zinc-300 hover:border-indigo-500 hover:text-indigo-300"
              title={s.title}
            >
              #{s.index} · {s.title} @ {s.stamp}
            </a>
          ))}
        </div>
      )}

      {error && (
        <div className="mx-4 mb-2 rounded border border-red-800 bg-red-950/40 p-2 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="flex gap-2 border-t border-zinc-800 p-3">
        <input
          className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
          placeholder={slug ? "Ask a question about this channel…" : "Ingest a channel to start chatting"}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask();
            }
          }}
          disabled={!slug || busy}
        />
        <button
          onClick={ask}
          disabled={!slug || busy || !input.trim()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          Send
        </button>
      </div>
    </section>
  );
}
