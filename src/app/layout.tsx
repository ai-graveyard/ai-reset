import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SiteFooter } from "./site-footer";

export const metadata: Metadata = {
  title: "AI Reset — Verified AI quota alerts",
  description:
    "Get an email when Codex or Claude Code resets or temporarily increases subscription usage limits.",
  metadataBase: new URL(process.env.AI_RESET_SITE_URL || "http://localhost:3000"),
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "AI Reset — Never miss a free AI quota reset",
    description:
      "Verified email alerts for Codex and Claude Code quota resets and temporary usage increases.",
    type: "website",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
  },
};

// Values mirror --paper in globals.css; preferences-controls.tsx keeps the
// meta tags in sync when the user toggles the theme manually.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf8f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0b12" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" data-language="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var r=document.documentElement;var t=localStorage.getItem("ai-reset-theme");if(t!=="light"&&t!=="dark")t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";var l=localStorage.getItem("ai-reset-language");if(l!=="en"&&l!=="zh")l=(navigator.language||"").toLowerCase().indexOf("zh")===0?"zh":"en";r.dataset.theme=t;r.dataset.language=l;r.lang=l==="zh"?"zh-CN":"en"}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
