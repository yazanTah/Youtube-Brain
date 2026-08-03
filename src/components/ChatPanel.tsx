"use client";

import React, { useEffect, useRef, useState } from "react";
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

/** Render inline elements (bold text and timestamp citation buttons) */
function renderInlineContent(text: string, msgSources: Source[]) {
  // Regex matches citations like [#1], [#2 - 4:47], [#3 @ 12:34] OR bold text **phrase**
  const regex = /(\[#\d+(?:[\s\-\@\:]+[\d\:]+)?\]|\*\*[^*]+\*\*)/g;
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    // Check citation match
    const citeMatch = part.match(/^\[#(\d+)(?:[\s\-\@\:]+([\d\:]+))?\]$/);
    if (citeMatch) {
      const index = parseInt(citeMatch[1], 10);
      const matchedStamp = citeMatch[2];
      const source = msgSources.find((s) => s.index === index);
      const displayStamp = matchedStamp || source?.stamp || "";
      const href = source?.url || "#";

      return (
        <a
          key={idx}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={source ? `${source.title} @ ${displayStamp}` : `Source #${index}`}
          className="inline-flex items-center gap-1 mx-1 my-0.5 px-2 py-0.5 border-2 border-white bg-white text-black font-mono text-xs font-black uppercase hover:bg-zinc-200 transition-all shadow-[2px_2px_0_0_#fff] active:translate-y-0.5"
        >
          #{index} {displayStamp ? `· ${displayStamp}` : ""}
        </a>
      );
    }

    // Check bold match
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-extrabold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }

    return <span key={idx}>{part}</span>;
  });
}

/** Parse full markdown string into structured HTML elements (lists, paragraphs, headers) */
function renderFormattedMessage(content: string, msgSources: Source[]) {
  if (!content) return null;

  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let currentList: string[] = [];

  const flushList = () => {
    if (currentList.length > 0) {
      blocks.push(
        <ul key={`ul-${blocks.length}`} className="my-2 space-y-2.5 pl-4 list-disc marker:text-white">
          {currentList.map((item, i) => (
            <li key={i} className="text-sm text-zinc-100 leading-relaxed pl-1">
              {renderInlineContent(item, msgSources)}
            </li>
          ))}
        </ul>
      );
      currentList = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      flushList();
      continue;
    }

    // Check if bullet point
    if (line.startsWith("* ") || line.startsWith("- ") || line.startsWith("• ")) {
      currentList.push(line.replace(/^[*•-]\s+/, ""));
    } else {
      flushList();
      // Heading vs normal paragraph
      if (line.startsWith("### ")) {
        blocks.push(
          <h4 key={i} className="text-base font-bold text-white mt-3 mb-1 font-mono uppercase tracking-wide">
            {renderInlineContent(line.slice(4), msgSources)}
          </h4>
        );
      } else if (line.startsWith("## ")) {
        blocks.push(
          <h3 key={i} className="text-lg font-black text-white mt-4 mb-2 font-mono uppercase tracking-wide border-b border-zinc-700 pb-1">
            {renderInlineContent(line.slice(3), msgSources)}
          </h3>
        );
      } else {
        blocks.push(
          <p key={i} className="text-sm leading-relaxed text-zinc-100 mb-2.5">
            {renderInlineContent(line, msgSources)}
          </p>
        );
      }
    }
  }
  flushList();

  return <div className="space-y-1 font-sans">{blocks}</div>;
}

export default function ChatPanel({ slug, apiKey }: { slug: string | null; apiKey: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState("");
  const chatContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages, busy]);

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
            const rawSources = ((Array.isArray(data) ? data : d.sources) as Source[]) || [];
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
    <section className="neo-card flex flex-col h-[560px] sm:h-[650px] lg:h-[calc(100vh-8.5rem)] min-h-[500px] max-h-[880px] w-full overflow-hidden">
      {/* Header */}
      <div className="border-b-2 border-white px-4 sm:px-5 py-3 sm:py-4 flex items-center justify-between bg-black shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-3 w-3 bg-white border border-black inline-block animate-pulse shrink-0" />
          <h2 className="font-mono text-xs sm:text-sm font-black uppercase tracking-wider text-white truncate">
            CHANNEL CHAT // RAG
          </h2>
        </div>
        {slug ? (
          <span className="neo-badge px-2.5 sm:px-3 py-1 font-mono text-[10px] sm:text-xs font-bold uppercase truncate max-w-[150px] sm:max-w-[240px] shrink-0">
            @{slug}
          </span>
        ) : (
          <span className="font-mono text-[10px] sm:text-xs text-zinc-500 uppercase shrink-0">
            NO CHANNEL
          </span>
        )}
      </div>

      {/* Message Thread Container */}
      <div
        ref={chatContainerRef}
        className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6 w-full scrollbar-thin bg-black"
      >
        {messages.length === 0 && (
          <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center p-4 sm:p-8">
            <div className="border-2 border-white bg-white text-black font-mono font-black text-sm sm:text-base px-4 py-2 uppercase mb-3 shadow-[4px_4px_0_0_#fff]">
              QUERY CHANNEL BRAIN
            </div>
            <p className="font-mono text-xs text-zinc-400 max-w-md uppercase tracking-wide">
              ASK ANY QUESTION ABOUT INGESTED VIDEOS. THE RETRIEVER SEARCHES ALL TRANSCRIPTS AND CITES SOURCE TIMESTAMPS.
            </p>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"} w-full`}>
            <div
              className={
                "max-w-[94%] sm:max-w-[88%] border-2 shadow-[4px_4px_0_0_#fff] px-4 py-3.5 " +
                (m.role === "user"
                  ? "bg-white text-black border-white font-mono font-bold text-sm"
                  : "bg-black text-white border-white")
              }
            >
              {m.role === "user"
                ? m.content
                : renderFormattedMessage(m.content, sources) || (busy && i === messages.length - 1 ? (
                    <span className="font-mono text-xs font-bold animate-pulse text-zinc-400">SEARCHING & GENERATING...</span>
                  ) : null)}
            </div>
          </div>
        ))}
      </div>

      {/* Sources Bar */}
      {sources.length > 0 && (
        <div className="border-t-2 border-white bg-black p-3 shrink-0">
          <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-zinc-400 mb-2">
            RETRIEVED EXCERPTS ({sources.length}):
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 max-w-full scrollbar-thin">
            {sources.map((s) => (
              <a
                key={s.index}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 max-w-[240px] sm:max-w-[300px] truncate border-2 border-white bg-black hover:bg-white hover:text-black px-3 py-1 font-mono text-xs font-bold transition-all"
                title={s.title}
              >
                #{s.index} · {s.title} [{s.stamp}]
              </a>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="mx-4 mb-3 border-2 border-red-500 bg-red-950/80 p-3 font-mono text-xs text-red-300 shrink-0">
          [ERROR] {error}
        </div>
      )}

      {/* Input Box Row */}
      <div className="border-t-2 border-white p-3 sm:p-4 bg-black shrink-0">
        <div className="flex gap-3 items-center">
          <input
            className="neo-input flex-1 px-4 py-3 font-mono text-xs sm:text-sm text-white placeholder:text-zinc-500 bg-black border-2 border-white focus:outline-none focus:shadow-[4px_4px_0_0_#fff] disabled:opacity-50 min-w-0"
            placeholder={slug ? "ASK A QUESTION..." : "INGEST OR SELECT A CHANNEL FIRST"}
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
            className="neo-button px-5 sm:px-7 py-3 text-xs sm:text-sm font-mono font-black uppercase tracking-wider disabled:opacity-40 shrink-0"
          >
            SEND
          </button>
        </div>
      </div>
    </section>
  );
}
