import "server-only";

import {
  claimPendingAlertDeliveries,
  findPublishedIngestedEventsSince,
  markDeliveryFailed,
  markDeliverySent,
  queueMissingAlertDeliveriesForEvent,
} from "@/lib/db/repository";
import {
  createSubscriptionToken,
  UNSUBSCRIBE_TOKEN_LIFETIME_SECONDS,
} from "@/lib/subscription-token";
import { alertEmailContent, sendAlertEmail } from "@/lib/resend";
import { siteUrl } from "@/lib/site-url";

const DELIVERY_BATCH_SIZE = 50;
const DELIVERY_CONCURRENCY = 5;
const RECOVERY_WINDOW_HOURS = 24;
const RETRY_DELAYS_MS = [5 * 60_000, 30 * 60_000];

export type AlertDeliveryOutcome = {
  claimed: number;
  sent: number;
  failed: number;
};

function nextAttemptAt(attemptCount: number) {
  const delay = RETRY_DELAYS_MS[attemptCount - 1];
  return delay ? new Date(Date.now() + delay).toISOString() : null;
}

function recoverRecentlyMissedAlertDeliveries() {
  const since = new Date(
    Date.now() - RECOVERY_WINDOW_HOURS * 60 * 60_000,
  ).toISOString();
  const events = findPublishedIngestedEventsSince(since);
  let queued = 0;

  for (const event of events) {
    queued += queueMissingAlertDeliveriesForEvent(
      event,
      alertEmailContent(event, "[unsubscribe link omitted]"),
    );
  }

  return queued;
}

export async function processPendingAlertDeliveries(): Promise<AlertDeliveryOutcome> {
  recoverRecentlyMissedAlertDeliveries();
  const deliveries = claimPendingAlertDeliveries(DELIVERY_BATCH_SIZE);
  const outcome: AlertDeliveryOutcome = {
    claimed: deliveries.length,
    sent: 0,
    failed: 0,
  };

  const send = async (delivery: (typeof deliveries)[number]) => {
    try {
      const unsubscribeToken = createSubscriptionToken(
        delivery.recipient,
        "unsubscribe",
        UNSUBSCRIBE_TOKEN_LIFETIME_SECONDS,
      );
      const base = siteUrl();
      const unsubscribeUrl = `${base}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
      const oneClickUnsubscribeUrl = `${base}/api/one-click-unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
      const result = await sendAlertEmail(
        delivery.recipient,
        delivery.event,
        { unsubscribeUrl, oneClickUnsubscribeUrl },
        delivery.idempotencyKey,
      );

      markDeliverySent(delivery.id, result.providerMessageId);
      outcome.sent += 1;
    } catch (error) {
      markDeliveryFailed(
        delivery.id,
        error,
        nextAttemptAt(delivery.attemptCount),
      );
      outcome.failed += 1;
      console.error(`[alerts] delivery ${delivery.id} failed:`, error);
    }
  };

  for (let index = 0; index < deliveries.length; index += DELIVERY_CONCURRENCY) {
    await Promise.all(deliveries.slice(index, index + DELIVERY_CONCURRENCY).map(send));
  }

  return outcome;
}
