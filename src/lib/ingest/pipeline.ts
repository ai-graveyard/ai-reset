import "server-only";

import {
  findActiveSourceByHandle,
  findKnownExternalIds,
  finishIngestRun,
  recordIngestedEvent,
  startIngestRun,
  type IngestRunTotals,
  type SourceRecord,
} from "@/lib/db/repository";
import { alertEmailContent } from "@/lib/resend";
import { discoverCodexResets, type DiscoveredPost } from "./codex-resets";
import { fetchSyndicatedPost, type SyndicatedPost } from "./syndication";

// The Codex reset feed is announced by one product leader; the sources table
// already carries the authority tier and role evidence for that handle.
const CODEX_SOURCE_HANDLE = "@thsottiaux";
const SOURCE_KEY = "codex-resets";

// Bounds how long a single run can take when the verification endpoint is slow
// or down. Leftovers are picked up by the next scheduled run.
const MAX_VERIFICATIONS_PER_RUN = 20;

// The discovery feed and the post's own timestamp must agree this closely,
// otherwise the candidate is held for review rather than published.
const TIMESTAMP_TOLERANCE_MS = 60_000;

// Matches the confidence the hand-reviewed historical events from this same
// account were imported with.
const VERIFIED_CONFIDENCE = 0.96;
const UNVERIFIED_CONFIDENCE = 0.5;

const SUMMARY_MAX_LENGTH = 600;

type ResetKind = "RESET_NOW" | "BANKED_RESET_AVAILABLE";

type Classification = {
  kind: ResetKind;
  basis: string;
};

export type IngestOutcome = {
  totals: IngestRunTotals;
  published: string[];
  candidates: Array<{ postId: string; reason: string }>;
};

// Discovery is a curated, single-purpose feed of reset announcements, so this
// stem check guards against a malformed third-party payload rather than
// filtering a mixed timeline. Match the stem, not a phrase: real announcements
// have said "usage reset", "reset button pressed", and "reseting rate limits"
// (sic), and any phrase list written against past wording goes stale.
const RESET_STEM_PATTERN = /\breset/i;

// Quota credited to the account to spend later instead of counters flushed now.
// Deliberately narrow: posts that announce a banked reset *on its own* are
// consistently worded this way, while posts that announce both ("a sneaky
// double reset", "fully reset ... and we will credit one additional") should
// stay RESET_NOW, because what reaches a subscriber is usable immediately.
const BANKED_ONLY_PATTERN =
  /\b(added|adding|credited|crediting|giving|gave)\b[^.!?]{0,40}\bbanked\s+reset\b/i;

function classifyResetKind(text: string): Classification | null {
  if (!RESET_STEM_PATTERN.test(text)) {
    return null;
  }

  if (BANKED_ONLY_PATTERN.test(text)) {
    return { kind: "BANKED_RESET_AVAILABLE", basis: "Announces a banked reset only" };
  }

  return { kind: "RESET_NOW", basis: "Announces a reset that applies immediately" };
}

function copyFor(kind: ResetKind, attribution: string) {
  if (kind === "BANKED_RESET_AVAILABLE") {
    return {
      titleEn: "Codex banked reset added to accounts",
      titleZh: "Codex 发放可自选时机使用的重置额度",
      summaryZh:
        `${attribution} 宣布为 Codex 与 ChatGPT Work 用户发放了 banked reset：` +
        "额度已记入账户，可自行选择时机使用，并非立即重置计数。英文原文见来源链接。",
    };
  }

  return {
    titleEn: "Codex usage limits reset",
    titleZh: "Codex 使用限额已重置",
    summaryZh:
      `${attribution} 宣布 Codex 与 ChatGPT Work 的使用限额已重置。英文原文见来源链接。`,
  };
}

function verify(candidate: DiscoveredPost, post: SyndicatedPost | null, source: SourceRecord) {
  if (!post) {
    return { ok: false as const, reason: "Post could not be verified against x.com" };
  }

  if (post.authorHandle.toLowerCase() !== (source.handle ?? "").toLowerCase()) {
    return {
      ok: false as const,
      reason: `Post author ${post.authorHandle} does not match source ${source.handle}`,
    };
  }

  const drift = Math.abs(
    new Date(post.createdAt).getTime() - new Date(candidate.claimedAt).getTime(),
  );

  if (drift > TIMESTAMP_TOLERANCE_MS) {
    return {
      ok: false as const,
      reason: `Discovery timestamp disagrees with the post by ${Math.round(drift / 1000)}s`,
    };
  }

  return { ok: true as const, reason: "Verified against the post on x.com" };
}

export async function ingestCodexResets(): Promise<IngestOutcome> {
  const source = findActiveSourceByHandle(CODEX_SOURCE_HANDLE);

  if (!source) {
    throw new Error(`No active source registered for ${CODEX_SOURCE_HANDLE}`);
  }

  const runId = startIngestRun(SOURCE_KEY);
  const totals: IngestRunTotals = {
    discovered: 0,
    published: 0,
    candidates: 0,
    deferred: 0,
    dropped: 0,
  };
  const published: string[] = [];
  const candidates: Array<{ postId: string; reason: string }> = [];

  try {
    const discovered = await discoverCodexResets();
    totals.discovered = discovered.length;

    const known = findKnownExternalIds(
      source.id,
      discovered.map((entry) => entry.postId),
    );
    // Newest first: this is an alerting product, so when a backlog exceeds one
    // run's budget the recent announcements — the ones the timeline shows and
    // subscribers care about — must land in the first pass, not the last.
    const fresh = discovered
      .filter((entry) => !known.has(entry.postId))
      .sort((a, b) => b.claimedAt.localeCompare(a.claimedAt));

    totals.deferred = Math.max(0, fresh.length - MAX_VERIFICATIONS_PER_RUN);

    // Sequential on purpose: this is a courtesy read against someone else's
    // CDN, and a run only ever has a handful of new posts after the backfill.
    for (const candidate of fresh.slice(0, MAX_VERIFICATIONS_PER_RUN)) {
      const post = await fetchSyndicatedPost(candidate.postId);
      const check = verify(candidate, post, source);

      // Classification runs on the verified text when we have it, and falls
      // back to what discovery claimed so an unverifiable post is still filed.
      const text = post?.text || candidate.claimedText;
      const classification = classifyResetKind(text);

      if (!classification) {
        totals.dropped += 1;
        continue;
      }

      const { kind, basis } = classification;
      const attribution = post
        ? `${post.authorName} (${post.authorHandle})`
        : `${source.name} (${source.handle ?? CODEX_SOURCE_HANDLE})`;
      const copy = copyFor(kind, attribution);
      // Publication turns on verification against the primary source, not on
      // how confidently the wording was typed.
      const status = check.ok ? "high_confidence" : "candidate";
      const reviewNotes = `${check.reason}; ${basis}`;
      const eventDetails = {
        product: source.product,
        eventType: kind,
        titleEn: copy.titleEn,
        titleZh: copy.titleZh,
        summaryEn: text.slice(0, SUMMARY_MAX_LENGTH),
        summaryZh: copy.summaryZh,
        occurredAt: post?.createdAt ?? candidate.claimedAt,
        confidence: check.ok ? VERIFIED_CONFIDENCE : UNVERIFIED_CONFIDENCE,
        sourceUrl: post
          ? `https://x.com/${post.authorHandle.slice(1)}/status/${post.id}`
          : candidate.claimedUrl,
        sourceAuthor: attribution,
      };

      const result = recordIngestedEvent({
        sourceId: source.id,
        externalId: candidate.postId,
        url: eventDetails.sourceUrl,
        author: post?.authorName ?? source.name,
        sourceAuthor: attribution,
        contentText: text,
        rawJson: post?.raw ?? null,
        publishedAt: eventDetails.occurredAt,
        provider: source.provider,
        product: source.product,
        eventType: kind,
        status,
        titleEn: copy.titleEn,
        titleZh: copy.titleZh,
        summaryEn: eventDetails.summaryEn,
        summaryZh: copy.summaryZh,
        plans: ["all"],
        regions: ["global"],
        confidence: eventDetails.confidence,
        reviewNotes,
        alertContent: alertEmailContent(
          eventDetails,
          "[unsubscribe link omitted]",
        ),
      });

      if (result === "duplicate") {
        totals.dropped += 1;
      } else if (result === "published") {
        totals.published += 1;
        published.push(candidate.postId);
      } else {
        totals.candidates += 1;
        candidates.push({ postId: candidate.postId, reason: reviewNotes });
      }
    }

    finishIngestRun(runId, { status: "succeeded", totals });

    return { totals, published, candidates };
  } catch (error) {
    finishIngestRun(runId, { status: "failed", totals, error });
    throw error;
  }
}
