import "server-only";

import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { cacheLife, cacheTag } from "next/cache";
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
    SET status = 'sent', provider_message_id = ?, sent_at = ?, updated_at = ?
    WHERE id = ?
  `).run(providerMessageId ?? null, timestamp, timestamp, deliveryId);
}

export function markDeliveryFailed(deliveryId: string, error: unknown) {
  const timestamp = now();
  const message = error instanceof Error ? error.message : "Unknown delivery error";
  prepared(`
    UPDATE deliveries
    SET status = 'failed', error_message = ?, updated_at = ?
    WHERE id = ?
  `).run(message.slice(0, 4000), timestamp, deliveryId);
}

export type RecentResetEvent = {
  id: string;
  product: string;
  occurred_at: string;
  source_url: string;
  source_author: string;
  email_sent: boolean;
};

export const PUBLISHED_EVENTS_CACHE_TAG = "published-events";

export async function getRecentResetSummary() {
  "use cache";
  cacheTag(PUBLISHED_EVENTS_CACHE_TAG);
  cacheLife("minutes");

  const counts = prepared(`
    SELECT
      COALESCE(SUM(CASE
        WHEN julianday(occurred_at) >= julianday('now', '-7 days') THEN 1
        ELSE 0
      END), 0) AS seven_day_count,
      COALESCE(SUM(CASE
        WHEN julianday(occurred_at) >= julianday('now', '-30 days') THEN 1
        ELSE 0
      END), 0) AS thirty_day_count
    FROM events
    WHERE published_at IS NOT NULL
      AND status IN ('confirmed', 'high_confidence', 'corrected')
      AND event_type = 'RESET_NOW'
  `).get() as { seven_day_count: number; thirty_day_count: number };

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
      AND julianday(events.occurred_at) >= julianday('now', '-7 days')
    ORDER BY events.occurred_at DESC, events.created_at DESC
    LIMIT 6
  `).all() as Array<Omit<RecentResetEvent, "email_sent"> & { email_sent: number }>;

  return {
    events: rows.map((event) => ({
      ...event,
      email_sent: event.email_sent === 1,
    })),
    sevenDayCount: counts.seven_day_count,
    thirtyDayCount: counts.thirty_day_count,
  };
}
