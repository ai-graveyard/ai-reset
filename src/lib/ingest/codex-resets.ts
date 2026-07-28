import "server-only";

// Discovery layer for the Codex half of the feed.
//
// codex-resets.com tracks @thsottiaux reset announcements and exposes them as
// JSON. It is an undocumented endpoint on a third-party site, so treat every
// field as untrusted: it tells us *which post ids to look at*, and nothing it
// says is written to an event until `fetchSyndicatedPost` confirms it against
// X's own CDN.
const CODEX_RESETS_ENDPOINT = "https://codex-resets.com/api/resets";
const REQUEST_TIMEOUT_MS = 10_000;
const POST_ID_PATTERN = /^\d{1,25}$/;
const MAX_CANDIDATES = 50;

export type DiscoveredPost = {
  postId: string;
  claimedUrl: string;
  claimedText: string;
  claimedAt: string;
};

type RawEvent = {
  tweet_id?: unknown;
  tweet_url?: unknown;
  text?: unknown;
  announced_at?: unknown;
};

function toDiscoveredPost(entry: RawEvent): DiscoveredPost | null {
  const { tweet_id: postId, tweet_url: url, text, announced_at: announcedAt } = entry;

  if (typeof postId !== "string" || !POST_ID_PATTERN.test(postId)) {
    return null;
  }

  if (typeof announcedAt !== "string" || Number.isNaN(new Date(announcedAt).getTime())) {
    return null;
  }

  return {
    postId,
    claimedUrl: typeof url === "string" ? url : `https://x.com/i/status/${postId}`,
    claimedText: typeof text === "string" ? text : "",
    claimedAt: new Date(announcedAt).toISOString(),
  };
}

export async function discoverCodexResets(): Promise<DiscoveredPost[]> {
  const response = await fetch(CODEX_RESETS_ENDPOINT, {
    headers: {
      Accept: "application/json",
      "User-Agent": "ai-reset/0.1 (+https://ai-reset.v2ai.org)",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`codex-resets.com responded with ${response.status}`);
  }

  const payload: unknown = await response.json();

  if (typeof payload !== "object" || payload === null) {
    throw new Error("codex-resets.com returned an unexpected payload");
  }

  const { events } = payload as { events?: unknown };

  if (!Array.isArray(events)) {
    throw new Error("codex-resets.com returned no events array");
  }

  return events
    .slice(0, MAX_CANDIDATES)
    .map((entry) => toDiscoveredPost((entry ?? {}) as RawEvent))
    .filter((entry): entry is DiscoveredPost => entry !== null);
}
