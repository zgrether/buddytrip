import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runWorker } from "@/server/lib/worker";

/** The schedule's door to the worker (src/server/lib/worker.ts). Only the database calls it, with WORKER_SECRET. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();

export async function POST(request: Request) {
  const secret = process.env.WORKER_SECRET;
  const sent = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(sent), digest(`Bearer ${secret}`))) return new NextResponse(null, { status: 401 });
  try {
    return NextResponse.json(await runWorker());
  } catch (e) {
    console.error("[worker] run failed:", e);
    return new NextResponse(null, { status: 500 });
  }
}
