import "server-only";

import { processPendingAlertDeliveries } from "@/lib/notifications/alerts";
import { ingestCodexResets } from "./pipeline";

// Poll frequently enough to surface a newly announced reset quickly while
// keeping the request volume against the two upstream sources reasonable.
const DEFAULT_INTERVAL_MINUTES = 10;

// The scheduler starts during server boot, which must not be blocked. Let the
// first pass land after the server is serving traffic.
const FIRST_RUN_DELAY_MS = 20_000;

declare global {
  var aiResetIngestTimer: NodeJS.Timeout | undefined;
}

function intervalMs() {
  const configured = Number(process.env.AI_RESET_INGEST_INTERVAL_MINUTES);
  const minutes = Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_INTERVAL_MINUTES;

  return minutes * 60_000;
}

// Deliberately does not call revalidateTag: that requires a request context
// ("Invariant: static generation store missing" from a bare timer). It is not
// needed here either — the timeline is cached with cacheLife("minutes"), which
// revalidates every minute on its own, and resets arrive roughly a week apart.
// POST /api/ingest still busts the tag for an operator who wants it immediately.
async function runOnce() {
  try {
    const outcome = await ingestCodexResets();

    console.log(
      `[ingest] ${JSON.stringify(outcome.totals)}`,
      outcome.candidates.length > 0 ? JSON.stringify(outcome.candidates) : "",
    );
  } catch (error) {
    // A failed pass is recorded in ingest_runs; never let it take the server
    // down, and let the next tick retry.
    console.error("[ingest] pass failed:", error);
  }

  try {
    const deliveries = await processPendingAlertDeliveries();

    if (deliveries.claimed > 0) {
      console.log(`[alerts] ${JSON.stringify(deliveries)}`);
    }
  } catch (error) {
    console.error("[alerts] delivery pass failed:", error);
  }
}

export function startIngestScheduler() {
  if (globalThis.aiResetIngestTimer) {
    return;
  }

  if (process.env.AI_RESET_INGEST_INTERVAL_MINUTES?.trim() === "0") {
    console.log("[ingest] scheduler disabled by AI_RESET_INGEST_INTERVAL_MINUTES=0");
    return;
  }

  const period = intervalMs();
  const timer = setInterval(runOnce, period);
  // Do not hold the process open on this timer alone.
  timer.unref?.();
  globalThis.aiResetIngestTimer = timer;

  setTimeout(runOnce, FIRST_RUN_DELAY_MS).unref?.();
  console.log(`[ingest] scheduler started, every ${period / 60_000} min`);
}
