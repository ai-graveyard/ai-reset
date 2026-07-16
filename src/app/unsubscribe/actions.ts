"use server";

import type { TokenActionState } from "../token-action-card";
import { verifySubscriptionToken } from "@/lib/subscription-token";
import { unsubscribeContact } from "@/lib/resend";
import { unsubscribeSubscriber } from "@/lib/db/repository";

export async function unsubscribe(
  _previousState: TokenActionState,
  formData: FormData,
): Promise<TokenActionState> {
  const token = formData.get("token");
  let payload = null;

  try {
    payload = typeof token === "string" ? verifySubscriptionToken(token, "unsubscribe") : null;
  } catch (error) {
    console.error("Unable to verify AI Reset unsubscribe request", error);
    return { status: "error", reason: "failed" };
  }

  if (!payload) {
    return { status: "error", reason: "invalid" };
  }

  try {
    // The local store is the source of truth; unsubscribe locally first so the
    // user's request succeeds even if the Resend sync below fails.
    unsubscribeSubscriber(payload.email);

    try {
      await unsubscribeContact(payload.email);
    } catch (error) {
      console.error("Unable to sync AI Reset unsubscribe to Resend", error);
    }

    return { status: "success" };
  } catch (error) {
    console.error("Unable to unsubscribe from AI Reset", error);
    return { status: "error", reason: "failed" };
  }
}
