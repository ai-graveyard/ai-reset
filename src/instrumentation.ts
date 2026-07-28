export async function register() {
  // better-sqlite3 and the ingest pipeline are Node-only; the hook also runs
  // for the Edge runtime, where the import would fail.
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const { startIngestScheduler } = await import("@/lib/ingest/scheduler");
  startIngestScheduler();
}
