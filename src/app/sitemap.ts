import type { MetadataRoute } from "next";

// Evaluated at build time: pass AI_RESET_SITE_URL as a build arg (see
// Dockerfile) so production sitemaps carry the real origin.
const base = process.env.AI_RESET_SITE_URL?.trim().replace(/\/$/, "") || "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${base}/`,
      changeFrequency: "daily",
      priority: 1,
    },
  ];
}
