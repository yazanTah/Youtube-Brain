// Parse subtitle/caption files (VTT and SRT) into clean, timestamped segments.

export interface Segment {
  /** Start time in seconds. */
  start: number;
  /** End time in seconds. */
  end: number;
  /** Cleaned plain text for this cue. */
  text: string;
}

/** A subtitle/caption file (VTT or SRT) parsed into timestamped text segments. */
export function parseSubtitles(content: string): Segment[] {
  if (!content || !content.trim()) return [];

  const normalized = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n\s*\n/);
  const cues: Segment[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim());
    const timingIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingIdx === -1) continue;

    const timing = parseTimingLine(lines[timingIdx]);
    if (!timing) continue;

    const textLines = lines.slice(timingIdx + 1).filter((l) => l.length > 0);
    const text = cleanSubText(textLines.join(" "));
    if (!text) continue;

    cues.push({ start: timing.start, end: timing.end, text });
  }

  return dedupeAndMerge(cues);
}

/** Concatenate all segment text into one plain-text string. */
export function segmentsToText(segments: Segment[]): string {
  return segments.map((s) => s.text).join(" ");
}

function parseTimingLine(line: string): { start: number; end: number } | null {
  // Strip VTT cue settings (e.g. "align:start position:0%") after the end time.
  const match = line.match(
    /(\d{1,2}:\d{2}:\d{2}[.,]\d{3}|\d{1,2}:\d{2}[.,]\d{3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{3}|\d{1,2}:\d{2}[.,]\d{3})/
  );
  if (!match) return null;
  return { start: toSeconds(match[1]), end: toSeconds(match[2]) };
}

function toSeconds(ts: string): number {
  const sep = ts.includes(",") ? "," : ".";
  const [hms, msPart] = ts.split(sep);
  const parts = hms.split(":").map(Number);
  let h = 0,
    m = 0,
    s = 0;
  if (parts.length === 3) [h, m, s] = parts;
  else if (parts.length === 2) [m, s] = parts;
  else s = parts[0] || 0;
  const millis = msPart ? parseInt(msPart, 10) : 0;
  return h * 3600 + m * 60 + s + millis / 1000;
}

function cleanSubText(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/<\d{1,2}:\d{2}:\d{2}\.\d{3}>/g, " ") // inline karaoke timing tags
    .replace(/<[^>]+>/g, "") // <c>, </c>, <i>, <b>, etc.
    .replace(/\[[^\]]*\]/g, "") // [music], [applause] noise
    .replace(/\s+/g, " ")
    .trim();
}

/** Merge consecutive identical cues and extend their end time. */
function dedupeAndMerge(cues: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const cue of cues) {
    const last = out[out.length - 1];
    if (last && last.text === cue.text) {
      last.end = Math.max(last.end, cue.end);
    } else if (last && cue.text.length > 0) {
      // Auto-captions sometimes roll forward: drop a cue if it is fully
      // contained in the previous cue's text (avoid stutter).
      if (last.text.includes(cue.text) && cue.text.length < last.text.length) {
        continue;
      }
      out.push({ ...cue });
    } else if (cue.text.length > 0) {
      out.push({ ...cue });
    }
  }
  return out;
}
