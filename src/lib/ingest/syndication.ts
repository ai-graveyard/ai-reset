import "server-only";

// X's embed CDN serves single posts as JSON without authentication. It backs
// the official embed widget, so it returns the canonical text and a
// second-accurate `created_at` — everything the verification layer needs to
// confirm a discovered candidate against the primary source.
//
// The `token` query parameter is not validated server-side; the widget derives
// it from the post id purely for cache keying.
const SYNDICATION_ENDPOINT = "https://cdn.syndication.twimg.com/tweet-result";
const REQUEST_TIMEOUT_MS = 10_000;
const POST_ID_PATTERN = /^\d{1,25}$/;

export type SyndicatedPost = {
  id: string;
  text: string;
  authorHandle: string;
  authorName: string;
  createdAt: string;
  raw: string;
};

type SyndicationResponse = {
  __typename?: string;
  id_str?: string;
  text?: string;
  created_at?: string;
  tombstone?: unknown;
  user?: {
    name?: string;
    screen_name?: string;
  };
};

// t.co links are appended to the visible text by X and carry no information a
// reader needs; the canonical URL is kept on the event itself.
function normalizeText(text: string) {
  return text
    .replace(/https:\/\/t\.co\/\w+/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function fetchSyndicatedPost(
  postId: string,
): Promise<SyndicatedPost | null> {
  if (!POST_ID_PATTERN.test(postId)) {
    return null;
  }

  const url = new URL(SYNDICATION_ENDPOINT);
  url.searchParams.set("id", postId);
  url.searchParams.set("lang", "en");
  url.searchParams.set("token", "ai-reset");

  let response: Response;

  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ai-reset/0.1 (+https://ai-reset.v2ai.org)",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  const body = await response.text();
  let payload: SyndicationResponse;

  try {
    payload = JSON.parse(body) as SyndicationResponse;
  } catch {
    return null;
  }

  // Deleted and protected posts still return 200 with a tombstone body.
  if (payload.tombstone || payload.__typename !== "Tweet") {
    return null;
  }

  const text = payload.text;
  const createdAt = payload.created_at;
  const handle = payload.user?.screen_name;

  if (!text || !createdAt || !handle) {
    return null;
  }

  const publishedAt = new Date(createdAt);

  if (Number.isNaN(publishedAt.getTime())) {
    return null;
  }

  return {
    id: payload.id_str ?? postId,
    text: normalizeText(text),
    authorHandle: `@${handle}`,
    authorName: payload.user?.name?.trim() || handle,
    createdAt: publishedAt.toISOString(),
    raw: body.slice(0, 20_000),
  };
}
