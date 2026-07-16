import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultCard } from "../result-card";
import { TokenActionCard } from "../token-action-card";
import { verifySubscriptionToken } from "@/lib/subscription-token";
import { unsubscribe } from "./actions";

export const metadata: Metadata = {
  title: "Unsubscribe from AI Reset alerts",
  robots: { index: false },
};

const invalidLink = {
  title: { en: "This unsubscribe link is invalid.", zh: "这个退订链接无效。" },
  description: {
    en: "No subscription was changed. Use the link from a recent AI Reset email.",
    zh: "订阅状态没有发生变化。请使用最近一封 AI Reset 邮件里的退订链接。",
  },
};

async function UnsubscribeContent({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const tokenValue = (await searchParams).token;
  const token = typeof tokenValue === "string" ? tokenValue : "";

  let payload = null;
  try {
    payload = verifySubscriptionToken(token, "unsubscribe");
  } catch (error) {
    console.error("Unable to verify AI Reset unsubscribe link", error);
  }

  if (!payload) {
    return (
      <ResultCard
        success={false}
        title={invalidLink.title}
        description={invalidLink.description}
      />
    );
  }

  return (
    <TokenActionCard
      action={unsubscribe}
      token={token}
      email={payload.email}
      icon="⏏"
      prompt={{
        title: { en: "Stop the alerts?", zh: "确定退订提醒？" },
        description: {
          en: "This address will no longer receive AI Reset quota alerts.",
          zh: "退订后，这个邮箱将不再收到 AI Reset 的额度提醒。",
        },
      }}
      button={{
        idle: { en: "Unsubscribe", zh: "确认退订" },
        pending: { en: "Unsubscribing…", zh: "退订中…" },
      }}
      success={{
        title: { en: "You’re unsubscribed.", zh: "你已成功退订。" },
        description: {
          en: "AI Reset will no longer send quota alerts to this address.",
          zh: "AI Reset 将不再向这个邮箱发送额度提醒。",
        },
      }}
      failure={{
        en: "We couldn’t unsubscribe you. Please try again in a moment.",
        zh: "暂时无法完成退订，请稍后再试一次。",
      }}
      invalid={invalidLink}
    />
  );
}

export default function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<main className="result-page" />}>
      <UnsubscribeContent searchParams={searchParams} />
    </Suspense>
  );
}
