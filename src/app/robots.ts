import type { MetadataRoute } from "next";

const base = process.env.AI_RESET_SITE_URL?.trim().replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Token-bearing pages and machine endpoints should never be crawled.
      disallow: ["/confirm", "/unsubscribe", "/api/"],
    },
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
