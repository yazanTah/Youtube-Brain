// Split transcript segments into retrieval-sized chunks with metadata.

import type { Segment } from "./transcript";

export interface Chunk {
  id: string;
  videoId: string;
  title: string;
  /** Full watch URL for the source video. */
  url: string;
  /** Approximate start time of this chunk within the video (seconds). */
  startSec: number;
  /** Approximate end time of this chunk within the video (seconds). */
  endSec: number;
  /** The transcript text contained in this chunk. */
  text: string;
}

interface VideoMeta {
  videoId: string;
  title: string;
  url: string;
}

interface Sentence {
  text: string;
  start: number;
  end: number;
}

/**
 * Chunk a list of timestamped transcript segments into ~targetLen-character
 * chunks with a small overlap. Each chunk carries the source video metadata
 * and an approximate time range so answers can cite a deep link.
 */
export function chunkSegments(
  segments: Segment[],
  meta: VideoMeta,
  targetLen = 1000,
  overlap = 150
): Chunk[] {
  const sentences = toSentences(segments);
  if (sentences.length === 0) return [];

  const chunks: Chunk[] = [];
  let i = 0;
  let idx = 0;

  while (i < sentences.length) {
    let len = 0;
    let j = i;
    while (j < sentences.length && len < targetLen) {
      len += sentences[j].text.length + 1;
      j++;
    }

    const start = sentences[i].start;
    const end = sentences[Math.min(j, sentences.length) - 1].end;
    const text = sentences
      .slice(i, j)
      .map((s) => s.text)
      .join(" ")
      .trim();

    if (text.length > 0) {
      chunks.push({
        id: `${meta.videoId}-${idx++}`,
        videoId: meta.videoId,
        title: meta.title,
        url: meta.url,
        startSec: Math.floor(start),
        endSec: Math.floor(end),
        text,
      });
    }

    // If we consumed through the end, this was the final chunk — stop sliding.
    if (j >= sentences.length) break;

    // Step forward, leaving ~overlap of sentences behind for context continuity.
    const step = Math.max(1, j - i - Math.max(1, Math.round(overlap / 40)));
    i += step;
  }

  return chunks;
}

function toSentences(segments: Segment[]): Sentence[] {
  const sentences: Sentence[] = [];
  for (const seg of segments) {
    const parts = splitSentences(seg.text);
    if (parts.length === 0) continue;

    const segLen = seg.text.length || 1;
    let cursor = seg.start;
    for (let k = 0; k < parts.length; k++) {
      const t = parts[k];
      const end =
        k === parts.length - 1 ? seg.end : cursor + (seg.end - seg.start) * (t.length / segLen);
      sentences.push({ text: t, start: cursor, end });
      cursor = end;
    }
  }
  return sentences;
}

function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?]*[.!?]+(?:\s|$)|[^.!?]+$/g) || [text];
  return parts.map((p) => p.trim()).filter(Boolean);
}
