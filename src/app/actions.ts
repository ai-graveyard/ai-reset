"use server";

import { headers } from "next/headers";
import { createSubscriptionToken } from "@/lib/subscription-token";
import { siteUrl } from "@/lib/site-url";
import {
  confirmationEmailContent,
  emailIdempotencyKey,
  sendConfirmationEmail,
} from "@/lib/resend";
import {
  countRecentConfirmationDeliveries,
  markDeliveryFailed,
  markDeliverySending,
  markDeliverySent,
  queueDelivery,
  upsertPendingSubscriber,
} from "@/lib/db/repository";

type SubscribeState = {
  status: "idle" | "success" | "error";
  messageKey: "idle" | "success" | "invalidEmail" | "sendFailed";
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SUBMISSION_COOLDOWN_MS = 60_000;
const IP_WINDOW_MS = 60_000;
const IP_MAX_SUBMISSIONS = 4;

// Per-IP sliding window. Entries are pruned on every call, so the map only
// ever holds IPs seen within the last window.
const submissionsByIp = new Map<string, number[]>();

function normalizeEmail(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

async function clientKey() {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for");

  if (forwarded) {
    const [firstHop] = forwarded.split(",");
    if (firstHop?.trim()) {
      return firstHop.trim();
    }
  }

  return requestHeaders.get("x-real-ip")?.trim() || "unknown";
}

function allowSubmissionFromIp(key: string, now: number) {
  for (const [ip, timestamps] of submissionsByIp) {
    const recent = timestamps.filter((time) => now - time < IP_WINDOW_MS);
    if (recent.length === 0) {
      submissionsByIp.delete(ip);
    } else {
      submissionsByIp.set(ip, recent);
    }
  }

  const recent = submissionsByIp.get(key) ?? [];

  if (recent.length >= IP_MAX_SUBMISSIONS) {
    return false;
  }

  recent.push(now);
  submissionsByIp.set(key, recent);
  return true;
}

export async function subscribe(
  _previousState: SubscribeState,
  formData: FormData,
): Promise<SubscribeState> {
  const email = normalizeEmail(formData.get("email"));
  const company = formData.get("company");

  // A filled hidden field strongly suggests an automated form submission.
  if (typeof company === "string" && company.length > 0) {
    return {
      status: "success",
      messageKey: "success",
    };
  }

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return {
      status: "error",
      messageKey: "invalidEmail",
    };
  }

  // Rate limits respond with a fake success so abusers learn nothing. The
  // email cooldown is backed by the deliveries table (failed sends do not
  // count, so a user can retry immediately after an error).
  if (!allowSubmissionFromIp(await clientKey(), Date.now())) {
    return {
      status: "success",
      messageKey: "success",
    };
  }

  try {
    const cooldownCutoff = new Date(Date.now() - SUBMISSION_COOLDOWN_MS).toISOString();

    if (countRecentConfirmationDeliveries(email, cooldownCutoff) > 0) {
      return {
        status: "success",
        messageKey: "success",
      };
    }

    const token = createSubscriptionToken(email, "confirm", 24 * 60 * 60);
    const confirmationUrl = `${siteUrl()}/confirm?token=${encodeURIComponent(token)}`;
    const subscriber = upsertPendingSubscriber(email);
    const content = confirmationEmailContent(confirmationUrl);
    const delivery = queueDelivery({
      subscriberId: subscriber.id,
      messageKind: "confirmation",
      recipient: email,
      subject: content.subject,
      contentText: content.text.replace(confirmationUrl, "[confirmation link omitted]"),
      contentHtml: content.html.replace(confirmationUrl, "#confirmation-link-omitted"),
      idempotencyKey: emailIdempotencyKey("confirm", token),
    });

    if (delivery.status !== "sent") {
      markDeliverySending(delivery.id);
      try {
        const result = await sendConfirmationEmail(email, confirmationUrl, token);
        markDeliverySent(delivery.id, result.providerMessageId);
      } catch (error) {
        markDeliveryFailed(delivery.id, error);
        throw error;
      }
    }

    return {
      status: "success",
      messageKey: "success",
    };
  } catch (error) {
    console.error("Unable to start AI Reset subscription", error);

    return {
      status: "error",
      messageKey: "sendFailed",
    };
  }
}
