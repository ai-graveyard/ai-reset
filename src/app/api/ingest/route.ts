import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { PUBLISHED_EVENTS_CACHE_TAG } from "@/lib/db/repository";
import { ingestCodexResets } from "@/lib/ingest/pipeline";
import { processPendingAlertDeliveries } from "@/lib/notifications/alerts";

function authorized(request: NextRequest) {
  const secret = process.env.AI_RESET_INGEST_SECRET?.trim();

  if (!secret) {
    return false;
  }

  const header = request.headers.get("authorization") ?? "";
  const presented = header.startsWith("Bearer ") ? header.slice(7) : "";
  const expected = Buffer.from(secret);
  const actual = Buffer.from(presented);

  // timingSafeEqual throws on length mismatch, so compare lengths separately.
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const outcome = await ingestCodexResets();

    // Cron drives this route from outside the app, so the timeline has to
    // expire immediately rather than on the next stale-while-revalidate pass.
    if (outcome.totals.published > 0) {
      revalidateTag(PUBLISHED_EVENTS_CACHE_TAG, { expire: 0 });
    }

    const deliveries = await processPendingAlertDeliveries();

    return Response.json({ ok: true, ...outcome, deliveries });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ingest failed";
    return Response.json({ ok: false, error: message }, { status: 502 });
  }
}
