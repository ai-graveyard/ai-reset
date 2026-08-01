import "server-only";

import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { cacheLife, cacheTag } from "next/cache";
import type { AlertEmailEvent, EmailContent } from "@/lib/resend";
import { getDatabase } from "./client";

const DEFAULT_PRODUCTS = ["codex", "claude_code"];

// better-sqlite3 recompiles SQL on every prepare(); cache statements per SQL
// string so hot paths reuse them across requests.
const statementCache = new Map<string, Database.Statement>();

function prepared(sql: string) {
  let statement = statementCache.get(sql);

  if (!statement) {
    statement = getDatabase().prepare(sql);
    statementCache.set(sql, statement);
  }

  return statement;
}

function now() {
  return new Date().toISOString();
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function alertIdempotencyKey(eventId: string, subscriberId: string) {
  const digest = createHash("sha256")
    .update(`${eventId}:${subscriberId}`)
    .digest("hex")
    .slice(0, 32);
  return `alert-${digest}`;
}

function insertAlertDeliveries(
  eventId: string,
  product: string,
  subscriberConfirmedBefore: string,
  content: EmailContent,
  timestamp: string,
) {
  const subscribers = prepared(`
    SELECT subscribers.id, subscribers.email
    FROM subscribers
    JOIN subscriptions ON subscriptions.subscriber_id = subscribers.id
    WHERE subscribers.status = 'active'
      AND subscribers.confirmed_at IS NOT NULL
      AND subscribers.confirmed_at <= ?
      AND subscriptions.product = ?
      AND subscriptions.enabled = 1
  `).all(subscriberConfirmedBefore, product) as Array<{ id: string; email: string }>;

  const queueAlert = prepared(`
    INSERT INTO deliveries (
      id, event_id, subscriber_id, message_kind, recipient_snapshot,
      subject, content_text, content_html, idempotency_key,
      queued_at, created_at, updated_at
    ) VALUES (?, ?, ?, 'alert', ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(idempotency_key) DO NOTHING
  `);
  let queued = 0;

  for (const subscriber of subscribers) {
    const result = queueAlert.run(
      randomUUID(),
      eventId,
      subscriber.id,
      normalizeEmail(subscriber.email),
      content.subject,
      content.text,
      content.html,
      alertIdempotencyKey(eventId, subscriber.id),
      timestamp,
      timestamp,
      timestamp,
    );
    queued += result.changes;
  }

  return queued;
}

export type SubscriberRecord = {
  id: string;
  email: string;
  status: "pending" | "active" | "unsubscribed" | "bounced" | "complained";
};

export function upsertPendingSubscriber(email: string): SubscriberRecord {
  const timestamp = now();
  const normalizedEmail = normalizeEmail(email);

  prepared(`
    INSERT INTO subscribers (id, email, status, created_at, updated_at)
    VALUES (?, ?, 'pending', ?, ?)
    ON CONFLICT(email) DO UPDATE SET
      status = CASE WHEN subscribers.status = 'active' THEN 'active' ELSE 'pending' END,
      updated_at = excluded.updated_at
  `).run(randomUUID(), normalizedEmail, timestamp, timestamp);

  return prepared("SELECT id, email, status FROM subscribers WHERE email = ?")
    .get(normalizedEmail) as SubscriberRecord;
}

export function confirmSubscriber(email: string): SubscriberRecord {
  const timestamp = now();
  const normalizedEmail = normalizeEmail(email);

  const confirm = getDatabase().transaction(() => {
    prepared(`
      INSERT INTO subscribers (id, email, status, confirmed_at, created_at, updated_at)
      VALUES (?, ?, 'active', ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET
        status = 'active',
        confirmed_at = COALESCE(subscribers.confirmed_at, excluded.confirmed_at),
        unsubscribed_at = NULL,
        updated_at = excluded.updated_at
    `).run(randomUUID(), normalizedEmail, timestamp, timestamp, timestamp);

    const subscriber = prepared("SELECT id, email, status FROM subscribers WHERE email = ?")
      .get(normalizedEmail) as SubscriberRecord;

    const enableProduct = prepared(`
      INSERT INTO subscriptions (id, subscriber_id, product, enabled, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, ?)
      ON CONFLICT(subscriber_id, product) DO UPDATE SET
        enabled = 1,
        updated_at = excluded.updated_at
    `);

    for (const product of DEFAULT_PRODUCTS) {
      enableProduct.run(randomUUID(), subscriber.id, product, timestamp, timestamp);
    }

    return subscriber;
  });

  return confirm();
}

export function unsubscribeSubscriber(email: string) {
  const timestamp = now();
  const normalizedEmail = normalizeEmail(email);

  const unsubscribe = getDatabase().transaction(() => {
    const subscriber = prepared("SELECT id FROM subscribers WHERE email = ?")
      .get(normalizedEmail) as { id: string } | undefined;

    if (!subscriber) {
      return false;
    }

    prepared(`
      UPDATE subscribers
      SET status = 'unsubscribed', unsubscribed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(timestamp, timestamp, subscriber.id);
    prepared("UPDATE subscriptions SET enabled = 0, updated_at = ? WHERE subscriber_id = ?")
      .run(timestamp, subscriber.id);

    return true;
  });

  return unsubscribe();
}

export type QueueDeliveryInput = {
  subscriberId: string;
  eventId?: string | null;
  messageKind: "confirmation" | "welcome" | "alert" | "correction" | "expiry_reminder";
  recipient: string;
  subject: string;
  contentText: string;
  contentHtml?: string | null;
  idempotencyKey?: string | null;
};

export type DeliveryRecord = {
  id: string;
  status: "queued" | "sending" | "sent" | "failed" | "skipped" | "bounced" | "complained";
};

export function queueDelivery(input: QueueDeliveryInput): DeliveryRecord {
  const timestamp = now();
  const id = randomUUID();

  prepared(`
    INSERT INTO deliveries (
      id, event_id, subscriber_id, message_kind, recipient_snapshot,
      subject, content_text, content_html, idempotency_key,
      queued_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(idempotency_key) DO NOTHING
  `).run(
    id,
    input.eventId ?? null,
    input.subscriberId,
    input.messageKind,
    normalizeEmail(input.recipient),
    input.subject,
    input.contentText,
    input.contentHtml ?? null,
    input.idempotencyKey ?? null,
    timestamp,
    timestamp,
    timestamp,
  );

  if (input.idempotencyKey) {
    return prepared("SELECT id, status FROM deliveries WHERE idempotency_key = ?")
      .get(input.idempotencyKey) as DeliveryRecord;
  }

  return { id, status: "queued" };
}

export function countRecentConfirmationDeliveries(recipient: string, sinceIso: string) {
  const { total } = prepared(`
    SELECT COUNT(*) AS total
    FROM deliveries
    WHERE recipient_snapshot = ?
      AND message_kind = 'confirmation'
      AND status != 'failed'
      AND queued_at > ?
  `).get(normalizeEmail(recipient), sinceIso) as { total: number };

  return total;
}

export function markDeliverySending(deliveryId: string) {
  const timestamp = now();
  prepared(`
    UPDATE deliveries
    SET status = 'sending', attempted_at = ?, error_message = NULL, updated_at = ?
    WHERE id = ?
  `).run(timestamp, timestamp, deliveryId);
}

export function markDeliverySent(deliveryId: string, providerMessageId?: string | null) {
  const timestamp = now();
  prepared(`
    UPDATE deliveries
    SET status = 'sent', provider_message_id = ?, sent_at = ?,
        next_attempt_at = NULL, updated_at = ?
    WHERE id = ?
  `).run(providerMessageId ?? null, timestamp, timestamp, deliveryId);
}

export function markDeliveryFailed(
  deliveryId: string,
  error: unknown,
  nextAttemptAt?: string | null,
) {
  const timestamp = now();
  const message = error instanceof Error ? error.message : "Unknown delivery error";
  prepared(`
    UPDATE deliveries
    SET status = 'failed', error_message = ?, next_attempt_at = ?, updated_at = ?
    WHERE id = ?
  `).run(message.slice(0, 4000), nextAttemptAt ?? null, timestamp, deliveryId);
}

export type ClaimedAlertDelivery = {
  id: string;
  recipient: string;
  idempotencyKey: string;
  attemptCount: number;
  event: AlertEmailEvent;
};

export type PublishedIngestedEvent = AlertEmailEvent & {
  id: string;
  publishedAt: string;
};

const MAX_ALERT_ATTEMPTS = 3;
const STALE_DELIVERY_MINUTES = 15;

export function findPublishedIngestedEventsSince(sinceIso: string): PublishedIngestedEvent[] {
  const rows = prepared(`
    SELECT
      id,
      product,
      event_type,
      title_en,
      title_zh,
      summary_en,
      summary_zh,
      occurred_at,
      confidence,
      source_url,
      source_author,
      published_at
    FROM events
    WHERE id LIKE 'ingest-event-%'
      AND published_at IS NOT NULL
      AND published_at >= ?
      AND status IN ('confirmed', 'high_confidence', 'corrected')
    ORDER BY published_at, id
  `).all(sinceIso) as Array<{
    id: string;
    product: string;
    event_type: string;
    title_en: string;
    title_zh: string;
    summary_en: string;
    summary_zh: string;
    occurred_at: string;
    confidence: number;
    source_url: string;
    source_author: string;
    published_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    product: row.product,
    eventType: row.event_type,
    titleEn: row.title_en,
    titleZh: row.title_zh,
    summaryEn: row.summary_en,
    summaryZh: row.summary_zh,
    occurredAt: row.occurred_at,
    confidence: row.confidence,
    sourceUrl: row.source_url,
    sourceAuthor: row.source_author,
    publishedAt: row.published_at,
  }));
}

export function queueMissingAlertDeliveriesForEvent(
  event: PublishedIngestedEvent,
  content: EmailContent,
) {
  const queue = getDatabase().transaction(() => insertAlertDeliveries(
    event.id,
    event.product,
    event.publishedAt,
    content,
    now(),
  ));

  return queue();
}

export function claimPendingAlertDeliveries(limit = 100): ClaimedAlertDelivery[] {
  const timestamp = now();
  const staleBefore = new Date(
    Date.now() - STALE_DELIVERY_MINUTES * 60_000,
  ).toISOString();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit), 500));

  const claim = getDatabase().transaction(() => {
    // A subscriber may opt out after an alert was queued but before it is sent.
    // Keep the audit row while making that queued work permanently ineligible.
    prepared(`
      UPDATE deliveries
      SET status = 'skipped', next_attempt_at = NULL, updated_at = ?
      WHERE message_kind = 'alert'
        AND status IN ('queued', 'failed')
        AND NOT EXISTS (
          SELECT 1
          FROM events
          JOIN subscribers ON subscribers.id = deliveries.subscriber_id
          JOIN subscriptions
            ON subscriptions.subscriber_id = subscribers.id
           AND subscriptions.product = events.product
          WHERE events.id = deliveries.event_id
            AND subscribers.status = 'active'
            AND subscriptions.enabled = 1
        )
    `).run(timestamp);

    const rows = prepared(`
      SELECT
        deliveries.id,
        deliveries.recipient_snapshot,
        deliveries.idempotency_key,
        deliveries.attempt_count,
        events.product,
        events.event_type,
        events.title_en,
        events.title_zh,
        events.summary_en,
        events.summary_zh,
        events.occurred_at,
        events.confidence,
        events.source_url,
        events.source_author
      FROM deliveries
      JOIN events ON events.id = deliveries.event_id
      JOIN subscribers ON subscribers.id = deliveries.subscriber_id
      JOIN subscriptions
        ON subscriptions.subscriber_id = subscribers.id
       AND subscriptions.product = events.product
      WHERE deliveries.message_kind = 'alert'
        AND deliveries.attempt_count < ?
        AND subscribers.status = 'active'
        AND subscriptions.enabled = 1
        AND (
          (
            deliveries.status IN ('queued', 'failed')
            AND COALESCE(deliveries.next_attempt_at, deliveries.queued_at) <= ?
          )
          OR (
            deliveries.status = 'sending'
            AND deliveries.attempted_at <= ?
          )
        )
      ORDER BY deliveries.queued_at, deliveries.id
      LIMIT ?
    `).all(
      MAX_ALERT_ATTEMPTS,
      timestamp,
      staleBefore,
      safeLimit,
    ) as Array<{
      id: string;
      recipient_snapshot: string;
      idempotency_key: string;
      attempt_count: number;
      product: string;
      event_type: string;
      title_en: string;
      title_zh: string;
      summary_en: string;
      summary_zh: string;
      occurred_at: string;
      confidence: number;
      source_url: string;
      source_author: string;
    }>;

    const markClaimed = prepared(`
      UPDATE deliveries
      SET status = 'sending', attempted_at = ?, attempt_count = attempt_count + 1,
          error_message = NULL, next_attempt_at = NULL, updated_at = ?
      WHERE id = ?
    `);

    for (const row of rows) {
      markClaimed.run(timestamp, timestamp, row.id);
    }

    return rows;
  });

  return claim().map((row) => ({
    id: row.id,
    recipient: row.recipient_snapshot,
    idempotencyKey: row.idempotency_key,
    attemptCount: row.attempt_count + 1,
    event: {
      product: row.product,
      eventType: row.event_type,
      titleEn: row.title_en,
      titleZh: row.title_zh,
      summaryEn: row.summary_en,
      summaryZh: row.summary_zh,
      occurredAt: row.occurred_at,
      confidence: row.confidence,
      sourceUrl: row.source_url,
      sourceAuthor: row.source_author,
    },
  }));
}

export type SourceRecord = {
  id: string;
  provider: string;
  product: string;
  name: string;
  handle: string | null;
};

export function findActiveSourceByHandle(handle: string): SourceRecord | undefined {
  return prepared(`
    SELECT id, provider, product, name, handle
    FROM sources
    WHERE handle = ? COLLATE NOCASE AND active = 1
    LIMIT 1
  `).get(handle) as SourceRecord | undefined;
}

export function findKnownExternalIds(sourceId: string, externalIds: string[]) {
  if (externalIds.length === 0) {
    return new Set<string>();
  }

  const placeholders = externalIds.map(() => "?").join(", ");
  const rows = prepared(`
    SELECT external_id
    FROM source_items
    WHERE source_id = ? AND external_id IN (${placeholders})
  `).all(sourceId, ...externalIds) as Array<{ external_id: string }>;

  return new Set(rows.map((row) => row.external_id));
}

export type IngestedEventInput = {
  sourceId: string;
  externalId: string;
  url: string;
  author: string;
  sourceAuthor: string;
  contentText: string;
  rawJson: string | null;
  publishedAt: string;
  provider: string;
  product: string;
  eventType: "RESET_NOW" | "BANKED_RESET_AVAILABLE";
  status: "candidate" | "high_confidence";
  titleEn: string;
  titleZh: string;
  summaryEn: string;
  summaryZh: string;
  plans: string[];
  regions: string[];
  confidence: number;
  reviewNotes: string;
  alertContent: EmailContent;
};

// Candidates that fail verification are still stored, with published_at left
// NULL so they stay off the public timeline until a human approves them.
export function recordIngestedEvent(input: IngestedEventInput) {
  const timestamp = now();
  const eventId = `ingest-event-${input.externalId}`;
  // Distinct from `input.publishedAt`, which is when the post went out on X.
  const publicAt = input.status === "high_confidence" ? timestamp : null;

  const record = getDatabase().transaction(() => {
    const inserted = prepared(`
      INSERT INTO source_items (
        id, source_id, external_id, url, author, content_text, raw_json,
        published_at, observed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT DO NOTHING
    `).run(
      `ingest-item-${input.externalId}`,
      input.sourceId,
      input.externalId,
      input.url,
      input.author,
      input.contentText,
      input.rawJson,
      input.publishedAt,
      timestamp,
      timestamp,
    );

    if (inserted.changes === 0) {
      return "duplicate" as const;
    }

    prepared(`
      INSERT INTO events (
        id, provider, product, event_type, status,
        title_en, title_zh, summary_en, summary_zh,
        plans_json, regions_json, starts_at, ends_at, occurred_at,
        confidence, source_url, source_author, published_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      eventId,
      input.provider,
      input.product,
      input.eventType,
      input.status,
      input.titleEn,
      input.titleZh,
      input.summaryEn,
      input.summaryZh,
      JSON.stringify(input.plans),
      JSON.stringify(input.regions),
      input.publishedAt,
      input.publishedAt,
      input.confidence,
      input.url,
      input.sourceAuthor,
      publicAt,
      timestamp,
      timestamp,
    );

    prepared(`
      INSERT INTO event_evidence (
        id, event_id, source_item_id, evidence_kind, source_url,
        source_author, excerpt, supports_event, created_at
      ) VALUES (?, ?, ?, 'primary', ?, ?, ?, 1, ?)
    `).run(
      `ingest-evidence-${input.externalId}`,
      eventId,
      `ingest-item-${input.externalId}`,
      input.url,
      input.sourceAuthor,
      input.contentText.slice(0, 2000),
      timestamp,
    );

    prepared(`
      INSERT INTO review_actions (
        id, event_id, actor, action, notes, previous_status, next_status, created_at
      ) VALUES (?, ?, 'ingest_pipeline', ?, ?, 'candidate', ?, ?)
    `).run(
      `ingest-review-${input.externalId}`,
      eventId,
      input.status === "high_confidence" ? "auto_publish" : "hold_for_review",
      input.reviewNotes,
      input.status,
      timestamp,
    );

    if (input.status === "high_confidence") {
      insertAlertDeliveries(
        eventId,
        input.product,
        timestamp,
        input.alertContent,
        timestamp,
      );
    }

    return input.status === "high_confidence"
      ? ("published" as const)
      : ("candidate" as const);
  });

  return record();
}

export function startIngestRun(sourceKey: string) {
  const id = randomUUID();
  prepared(`
    INSERT INTO ingest_runs (id, source_key, status, started_at)
    VALUES (?, ?, 'running', ?)
  `).run(id, sourceKey, now());

  return id;
}

export type IngestRunTotals = {
  discovered: number;
  published: number;
  candidates: number;
  deferred: number;
  dropped: number;
};

export function finishIngestRun(
  runId: string,
  outcome: { status: "succeeded" | "failed"; totals: IngestRunTotals; error?: unknown },
) {
  const message =
    outcome.error instanceof Error
      ? outcome.error.message
      : outcome.error
        ? String(outcome.error)
        : null;

  prepared(`
    UPDATE ingest_runs
    SET status = ?, discovered_count = ?, published_count = ?, candidate_count = ?,
        deferred_count = ?, dropped_count = ?, error_message = ?, finished_at = ?
    WHERE id = ?
  `).run(
    outcome.status,
    outcome.totals.discovered,
    outcome.totals.published,
    outcome.totals.candidates,
    outcome.totals.deferred,
    outcome.totals.dropped,
    message?.slice(0, 4000) ?? null,
    now(),
    runId,
  );
}

export type RecentResetEvent = {
  id: string;
  product: string;
  occurred_at: string;
  source_url: string;
  source_author: string;
  email_sent: boolean;
};

// One cell of the reset map: a single UTC+8 calendar day.
export type ResetMapDay = {
  date: string;
  count: number;
  products: string[];
};

export const RESET_MAP_DAYS = 30;
export const RESET_RECENT_DAYS = 7;
const TIMELINE_EVENT_LIMIT = 6;

export const PUBLISHED_EVENTS_CACHE_TAG = "published-events";

const DISPLAY_TIME_ZONE = "Asia/Shanghai";
const DISPLAY_TIME_ZONE_OFFSET_HOURS = 8;
const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function displayDayKey(value: Date) {
  const parts = DISPLAY_DATE_FORMATTER.formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";

  return `${part("year")}-${part("month")}-${part("day")}`;
}

// The map counts whole UTC+8 calendar days, so the totals next to it come from the
// same buckets rather than a rolling -30/-7 day window.
function buildDayKeys(days: number) {
  // Use a UTC date as a stable stand-in for the UTC+8 date key. Calendar-day
  // arithmetic is then independent of the server's local timezone.
  const today = new Date(`${displayDayKey(new Date())}T00:00:00Z`);

  return Array.from({ length: days }, (_, index) => {
    const day = new Date(today);
    day.setUTCDate(day.getUTCDate() - (days - 1 - index));
    return displayDayKey(day);
  });
}

export async function getRecentResetSummary() {
  "use cache";
  cacheTag(PUBLISHED_EVENTS_CACHE_TAG);
  cacheLife("minutes");

  const rows = prepared(`
    SELECT
      events.id,
      events.product,
      events.occurred_at,
      events.source_url,
      events.source_author,
      EXISTS (
        SELECT 1
        FROM deliveries
        WHERE deliveries.event_id = events.id
          AND deliveries.message_kind IN ('alert', 'correction')
          AND deliveries.status = 'sent'
      ) AS email_sent
    FROM events
    WHERE events.published_at IS NOT NULL
      AND events.status IN ('confirmed', 'high_confidence', 'corrected')
      AND events.event_type = 'RESET_NOW'
      AND julianday(events.occurred_at) >= julianday(
        datetime('now', '+${DISPLAY_TIME_ZONE_OFFSET_HOURS} hours', 'start of day',
          '-${DISPLAY_TIME_ZONE_OFFSET_HOURS} hours', ?)
      )
    ORDER BY events.occurred_at DESC, events.created_at DESC
  `).all(`-${RESET_MAP_DAYS - 1} days`) as Array<
    Omit<RecentResetEvent, "email_sent"> & { email_sent: number }
  >;

  const events = rows.map((event) => ({
    ...event,
    email_sent: event.email_sent === 1,
  }));

  const buckets = new Map<string, ResetMapDay>(
    buildDayKeys(RESET_MAP_DAYS).map((date) => [date, { date, count: 0, products: [] }]),
  );

  for (const event of events) {
    const occurredAt = new Date(event.occurred_at);
    if (Number.isNaN(occurredAt.getTime())) {
      continue;
    }

    const bucket = buckets.get(displayDayKey(occurredAt));
    if (!bucket) {
      continue;
    }

    bucket.count += 1;
    if (!bucket.products.includes(event.product)) {
      bucket.products.push(event.product);
    }
  }

  const days = [...buckets.values()];
  const countResets = (window: ResetMapDay[]) =>
    window.reduce((total, day) => total + day.count, 0);

  return {
    events: events.slice(0, TIMELINE_EVENT_LIMIT),
    days,
    sevenDayCount: countResets(days.slice(-RESET_RECENT_DAYS)),
    thirtyDayCount: countResets(days),
  };
}
