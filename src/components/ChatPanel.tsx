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

function renderMessageContent(content: string, msgSources: Source[]) {
  if (!content) return null;
  const parts = content.split(/(\[#\d+\])/g);
  return parts.map((part, idx) => {
    const match = part.match(/^\[#(\d+)\]$/);
    if (match) {
      const index = parseInt(match[1], 10);
      const source = msgSources.find((s) => s.index === index);
      if (source) {
        return (
          <a
            key={idx}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            title={`${source.title} @ ${source.stamp}`}
            className="inline-flex items-center mx-0.5 border-2 border-white bg-black px-1.5 py-0.5 text-xs font-mono font-bold text-white hover:bg-white hover:text-black transition-colors"
          >
            #{index}·{source.stamp}
          </a>
        );
      }
    }
    return <span key={idx}>{part}</span>;
  });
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
          const d = data as Record<string, unknown>;
          if (event === "sources") {
            const rawSources = (Array.isArray(data) ? data : d.sources) as Source[] || [];
            setSources(rawSources);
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
    <section className="brut-card flex flex-col">
      <div className="flex items-center justify-between border-b-2 border-white px-5 py-3">
        <span className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-400">
          04 · Ask
        </span>
        {slug ? (
          <span className="truncate pl-3 font-mono text-[10px] uppercase tracking-widest text-zinc-500">
            {slug}
          </span>
        ) : null}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5" style={{ minHeight: 360, maxHeight: "60vh" }}>
        {messages.length === 0 && (
          <div className="border-2 border-white px-4 py-6 text-center text-sm text-zinc-500">
            <span className="font-mono uppercase tracking-widest">Ask</span> anything about the channel.
            Answers cite the source video + timestamp.
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-right" : ""}>
            <div
              className={
                "inline-block max-w-[85%] whitespace-pre-wrap px-3 py-2 text-left text-sm " +
                (m.role === "user"
                  ? "border-2 border-white bg-white text-black shadow-[4px_4px_0_0_#fff]"
                  : "border-2 border-white bg-black text-white")
              }
            >
              {m.role === "user"
                ? m.content
                : renderMessageContent(m.content, sources) || (busy ? "_" : "")}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {sources.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t-2 border-white px-5 py-3">
          {sources.map((s) => (
            <a
              key={s.index}
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="border-2 border-white bg-black px-2 py-1 font-mono text-[11px] uppercase tracking-wide text-white transition-colors hover:bg-white hover:text-black"
              title={`${s.title} @ ${s.stamp}`}
            >
              #{s.index}·{s.stamp}
            </a>
          ))}
        </div>
      )}

      {error && (
        <div className="mx-5 mb-3 border-2 border-red-500 bg-black px-3 py-2 text-xs text-red-400">
          {error}
        </div>
      )}

      <div className="flex gap-2 border-t-2 border-white p-3">
        <input
          className="flex-1 border-2 border-white bg-transparent px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:shadow-[4px_4px_0_0_#fff] focus:outline-none"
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
          className="brut-press border-2 border-white bg-white px-4 py-2 text-sm font-bold uppercase tracking-wide text-black shadow-[4px_4px_0_0_#fff] transition hover:bg-zinc-200 disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </section>
  );
}
