import { isYtDlpAvailable } from "@/lib/ytdlp";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Report whether the yt-dlp dependency is importable on this machine. */
export async function GET() {
  const ytdlp = await isYtDlpAvailable();
  return NextResponse.json({ ytdlp });
}
