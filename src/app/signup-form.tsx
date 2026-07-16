"use client";

import { useActionState } from "react";
import { subscribe } from "./actions";

const initialState = {
  status: "idle" as const,
  messageKey: "idle" as const,
};

const messages = {
  idle: {
    en: "One email to confirm. Then you’re on the list.",
    zh: "只需确认一次邮箱，之后就能收到提醒。",
  },
  success: {
    en: "Check your inbox to confirm your AI Reset alerts.",
    zh: "请前往邮箱确认订阅 AI Reset 提醒。",
  },
  invalidEmail: {
    en: "Enter a valid email address.",
    zh: "请输入有效的邮箱地址。",
  },
  sendFailed: {
    en: "We couldn’t send the confirmation email. Please try again.",
    zh: "确认邮件发送失败，请稍后重试。",
  },
};

export function SignupForm() {
  const [state, formAction, pending] = useActionState(subscribe, initialState);

  return (
    <div className="signup-block">
      <form className="signup-form" action={formAction}>
        <div className="email-field">
          <label htmlFor="email">
            <span className="lang-en" lang="en">YOUR EMAIL</span>
            <span className="lang-zh" lang="zh-CN">你的邮箱</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={254}
            required
            aria-describedby="signup-message"
          />
        </div>
        <div className="company-field" aria-hidden="true">
          <label htmlFor="company">Company</label>
          <input
            id="company"
            name="company"
            type="text"
            tabIndex={-1}
            autoComplete="off"
          />
        </div>
        <button type="submit" disabled={pending}>
          <span className="lang-en" lang="en">{pending ? "Sending…" : "Alert me"}</span>
          <span className="lang-zh" lang="zh-CN">{pending ? "发送中…" : "提醒我"}</span>
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
          </svg>
        </button>
      </form>
      <p
        id="signup-message"
        className={`form-message form-message-${state.status}`}
        aria-live="polite"
      >
        <span className="lang-en" lang="en">{messages[state.messageKey].en}</span>
        <span className="lang-zh" lang="zh-CN">{messages[state.messageKey].zh}</span>
      </p>
    </div>
  );
}
