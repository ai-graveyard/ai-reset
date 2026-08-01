import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export type SubscriptionTokenPurpose = "confirm" | "unsubscribe";

export const UNSUBSCRIBE_TOKEN_LIFETIME_SECONDS = 10 * 365 * 24 * 60 * 60;

type TokenPayload = {
  email: string;
  exp: number;
  purpose: SubscriptionTokenPurpose;
};

function tokenSecret() {
  const secret = process.env.AI_RESET_TOKEN_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("AI_RESET_TOKEN_SECRET must contain at least 32 characters");
  }

  return secret;
}

function sign(encodedPayload: string) {
  return createHmac("sha256", tokenSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function createSubscriptionToken(
  email: string,
  purpose: SubscriptionTokenPurpose,
  lifetimeSeconds: number,
) {
  const payload: TokenPayload = {
    email,
    purpose,
    exp: Math.floor(Date.now() / 1000) + lifetimeSeconds,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    "base64url",
  );

  return `${encodedPayload}.${sign(encodedPayload)}`;
}

export function verifySubscriptionToken(
  token: string,
  expectedPurpose: SubscriptionTokenPurpose,
): TokenPayload | null {
  const [encodedPayload, providedSignature, ...extraParts] = token.split(".");

  if (!encodedPayload || !providedSignature || extraParts.length > 0) {
    return null;
  }

  const expectedSignature = sign(encodedPayload);
  const provided = Buffer.from(providedSignature);
  const expected = Buffer.from(expectedSignature);

  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<TokenPayload>;

    if (
      typeof payload.email !== "string" ||
      typeof payload.exp !== "number" ||
      payload.purpose !== expectedPurpose ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return payload as TokenPayload;
  } catch {
    return null;
  }
}
