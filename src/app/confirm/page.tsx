import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultCard } from "../result-card";
import { TokenActionCard } from "../token-action-card";
import { verifySubscriptionToken } from "@/lib/subscription-token";
import { confirmSubscription } from "./actions";

export const metadata: Metadata = {
  title: "Confirm your AI Reset alerts",
  robots: { index: false },
};

const invalidLink = {
  title: { en: "This confirmation link is invalid.", zh: "这个确认链接无效。" },
  description: {
    en: "The link may have expired. Return home and enter your email again to receive a new one.",
    zh: "链接可能已经过期。请返回首页重新输入邮箱，获取新的确认链接。",
  },
};

async function ConfirmContent({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const tokenValue = (await searchParams).token;
  const token = typeof tokenValue === "string" ? tokenValue : "";

  let payload = null;
  try {
    payload = verifySubscriptionToken(token, "confirm");
  } catch (error) {
    console.error("Unable to verify AI Reset confirmation", error);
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
      action={confirmSubscription}
      token={token}
      email={payload.email}
      icon="✉"
      prompt={{
        title: { en: "One click to activate your alerts.", zh: "点击一下，开启提醒。" },
        description: {
          en: "Confirm that this address should receive verified Codex and Claude Code quota alerts.",
          zh: "确认使用这个邮箱接收经过核实的 Codex 和 Claude Code 额度提醒。",
        },
      }}
      button={{
        idle: { en: "Confirm alerts", zh: "确认订阅" },
        pending: { en: "Confirming…", zh: "确认中…" },
      }}
      success={{
        title: { en: "Your alerts are active.", zh: "提醒已经生效。" },
        description: {
          en: "You’re subscribed to verified Codex and Claude Code quota alerts. A welcome email is on its way.",
          zh: "你已订阅经过核实的 Codex 和 Claude Code 额度提醒，欢迎邮件正在发送。",
        },
      }}
      failure={{
        en: "We couldn’t finish the subscription. Please try again in a moment.",
        zh: "订阅暂未完成，请稍后再试一次。",
      }}
      invalid={invalidLink}
    />
  );
}

export default function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<main className="result-page" />}>
      <ConfirmContent searchParams={searchParams} />
    </Suspense>
  );
}
