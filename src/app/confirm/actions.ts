"use server";

import type { TokenActionState } from "../token-action-card";
import { createSubscriptionToken, verifySubscriptionToken } from "@/lib/subscription-token";
import { siteUrl } from "@/lib/site-url";
import {
  emailIdempotencyKey,
  ensureSubscribedContact,
  sendWelcomeEmail,
  welcomeEmailContent,
} from "@/lib/resend";
import {
  confirmSubscriber,
  markDeliveryFailed,
  markDeliverySending,
  markDeliverySent,
  queueDelivery,
} from "@/lib/db/repository";

const UNSUBSCRIBE_TOKEN_LIFETIME_SECONDS = 10 * 365 * 24 * 60 * 60;

export async function confirmSubscription(
  _previousState: TokenActionState,
  formData: FormData,
): Promise<TokenActionState> {
  const token = formData.get("token");
  let payload = null;

  try {
    payload = typeof token === "string" ? verifySubscriptionToken(token, "confirm") : null;
  } catch (error) {
    console.error("Unable to verify AI Reset confirmation", error);
    return { status: "error", reason: "failed" };
  }

  if (!payload) {
    return { status: "error", reason: "invalid" };
  }

  try {
    const subscriber = confirmSubscriber(payload.email);

    // Keeping Resend contacts in sync is best-effort: a provider hiccup must
    // not fail the confirmation the user just completed.
    try {
      await ensureSubscribedContact(payload.email);
    } catch (error) {
      console.error("Unable to sync AI Reset contact to Resend", error);
    }

    const unsubscribeToken = createSubscriptionToken(
      payload.email,
      "unsubscribe",
      UNSUBSCRIBE_TOKEN_LIFETIME_SECONDS,
    );
    const base = siteUrl();
    const unsubscribeUrl = `${base}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
    const oneClickUnsubscribeUrl = `${base}/api/one-click-unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
    const content = welcomeEmailContent(unsubscribeUrl);
    const delivery = queueDelivery({
      subscriberId: subscriber.id,
      messageKind: "welcome",
      recipient: payload.email,
      subject: content.subject,
      contentText: content.text.replace(unsubscribeUrl, "[unsubscribe link omitted]"),
      contentHtml: content.html.replace(unsubscribeUrl, "#unsubscribe-link-omitted"),
      idempotencyKey: emailIdempotencyKey("welcome", token as string),
    });

    if (delivery.status !== "sent") {
      markDeliverySending(delivery.id);
      try {
        const result = await sendWelcomeEmail(
          payload.email,
          { unsubscribeUrl, oneClickUnsubscribeUrl },
          token as string,
        );
        markDeliverySent(delivery.id, result.providerMessageId);
      } catch (error) {
        markDeliveryFailed(delivery.id, error);
        throw error;
      }
    }

    return { status: "success" };
  } catch (error) {
    console.error("Unable to confirm AI Reset subscription", error);
    return { status: "error", reason: "failed" };
  }
}
