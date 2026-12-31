import { NextResponse, type NextRequest } from "next/server";
import { hashInLink, setStopped } from "@/server/lib/stopLink";

export const maxDuration = 30;
export const dynamic = "force-dynamic";

/**
 * POST is a mail app's own Unsubscribe button (RFC 8058), and the stop page's. A mail app sends no cookies and shows the
 * person nothing we answer, so it stops at once and is never redirected. DELETE takes the stop away: Allow invites again.
 * Not tRPC, which the middleware keeps for people who are signed in.
 */
export const POST = (request: NextRequest) => set(request, true);
export const DELETE = (request: NextRequest) => set(request, false);

async function set(request: NextRequest, stopped: boolean) {
  const { searchParams } = request.nextUrl;
  try {
    const hash = hashInLink({ a: searchParams.get("a"), s: searchParams.get("s") });
    if (!hash) return new NextResponse(null, { status: 400 });
    await setStopped(hash, stopped);
    return new NextResponse(null, { status: 200 });
  } catch (e) {
    console.error("[stop] couldn't save:", e instanceof Error ? e.message : e);
    return new NextResponse(null, { status: 500 });
  }
}

/** Opened as a page, by a person or a scanner: the page that asks. Relative, so it stays on the address they are on. */
export function GET(request: NextRequest) {
  return new NextResponse(null, { status: 307, headers: { location: `/stop${request.nextUrl.search}` } });
}
