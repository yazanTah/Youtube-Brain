import { listChannels } from "@/lib/store";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-static";

/** List all previously-ingested channels (for the UI selector). */
export async function GET() {
  return NextResponse.json({ channels: listChannels() });
}
