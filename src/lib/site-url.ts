import "server-only";

export function siteUrl() {
  const configured = process.env.AI_RESET_SITE_URL?.trim().replace(/\/$/, "");

  if (configured) {
    return configured;
  }

  // Emails must never carry localhost links, so refuse to guess in production.
  if (process.env.NODE_ENV !== "production") {
    return "http://localhost:3000";
  }

  throw new Error("AI_RESET_SITE_URL is not configured");
}
