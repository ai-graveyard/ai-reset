import { Suspense } from "react";
import { connection } from "next/server";
import {
  getRecentResetSummary,
  type RecentResetEvent,
} from "@/lib/db/repository";
import { LocalizedText } from "./localized-text";

const DISPLAY_TIME_ZONE = "UTC";

function formatDate(value: string, locale: "en-US" | "zh-CN") {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(locale, {
    month: locale === "en-US" ? "short" : "numeric",
    day: "numeric",
    timeZone: DISPLAY_TIME_ZONE,
  }).format(date);
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "--:--";
  }

  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: DISPLAY_TIME_ZONE,
  }).format(date);
}

function productDetails(event: RecentResetEvent) {
  if (event.product.toLowerCase().includes("claude")) {
    return { label: "Claude Code", className: "is-claude", mark: "CL" };
  }

  return { label: "Codex", className: "is-codex", mark: "CX" };
}

function ResetEvent({ event }: { event: RecentResetEvent }) {
  const product = productDetails(event);

  return (
    <article className="timeline-event">
      <time className="timeline-time" dateTime={event.occurred_at}>
        <strong>{formatTime(event.occurred_at)}</strong>
        <span className="lang-en" lang="en">{formatDate(event.occurred_at, "en-US")}</span>
        <span className="lang-zh" lang="zh-CN">{formatDate(event.occurred_at, "zh-CN")}</span>
        <small>{DISPLAY_TIME_ZONE}</small>
      </time>

      <span className="timeline-marker" aria-hidden="true" />

      <div className="timeline-event-main">
        <span className={`timeline-product-mark ${product.className}`} aria-hidden="true">
          {product.mark}
        </span>
        <div>
          <strong className="timeline-product">{product.label}</strong>
          <span className="timeline-reset-label">
            <LocalizedText en="USAGE RESET" zh="额度已重置" />
          </span>
        </div>
      </div>

      <div className="timeline-event-actions">
        <span className={event.email_sent ? "mail-state is-sent" : "mail-state"}>
          <span aria-hidden="true" />
          <LocalizedText
            en={event.email_sent ? "EMAIL SENT" : "VERIFIED"}
            zh={event.email_sent ? "邮件已发送" : "已核验"}
          />
        </span>
        <a href={event.source_url} target="_blank" rel="noreferrer">
          <LocalizedText en="SOURCE" zh="来源" />
          <span aria-hidden="true">↗</span>
          <span className="sr-only"> · {event.source_author}</span>
        </a>
      </div>
    </article>
  );
}

function SummaryStats({ sevenDayCount, thirtyDayCount }: { sevenDayCount: number; thirtyDayCount: number }) {
  return (
    <div className="history-stats" aria-label="Recent reset totals / 近期重置统计">
      <div>
        <strong>{sevenDayCount}</strong>
        <span><LocalizedText en="LAST 7 DAYS" zh="近 7 天" /></span>
      </div>
      <div>
        <strong>{thirtyDayCount}</strong>
        <span><LocalizedText en="LAST 30 DAYS" zh="近 30 天" /></span>
      </div>
    </div>
  );
}

function EmptyTimeline() {
  return (
    <div className="history-empty">
      <span aria-hidden="true">00</span>
      <div>
        <strong><LocalizedText en="No resets in the last 30 days." zh="近 30 天没有重置。" /></strong>
        <p><LocalizedText en="Monitoring continues." zh="监控仍在继续。" /></p>
      </div>
    </div>
  );
}

function HistoryFallback() {
  return (
    <div className="history-summary-loading" aria-label="Loading recent resets / 正在加载近期重置">
      <span />
      <span />
      <span />
    </div>
  );
}

async function RecentResetSummary() {
  // Keep synchronous better-sqlite3 queries out of prerendering.
  await connection();
  const result = await getRecentResetSummary();

  return (
    <div className="history-summary">
      <SummaryStats
        sevenDayCount={result.sevenDayCount}
        thirtyDayCount={result.thirtyDayCount}
      />

      <div className="timeline-section" aria-label="Resets in the last 30 days / 最近 30 天重置时间线">
        {result.events.length > 0 ? (
          <div className="timeline-list">
            {result.events.map((event) => <ResetEvent key={event.id} event={event} />)}
          </div>
        ) : (
          <EmptyTimeline />
        )}
      </div>
    </div>
  );
}

export function HistorySection() {
  return (
    <section className="history-block" id="history">
      <div className="history-shell">
        <header className="history-header">
          <div>
            <p className="history-kicker">02 / RECENT RESETS</p>
            <h2><LocalizedText en="Reset timeline." zh="近期重置。" /></h2>
          </div>
          <p className="history-intro">
            <LocalizedText
              en="Only verified Codex and Claude Code resets from the last 30 days."
              zh="只显示最近 30 天已核验的 Codex 与 Claude Code 重置。"
            />
          </p>
        </header>

        <Suspense fallback={<HistoryFallback />}>
          <RecentResetSummary />
        </Suspense>
      </div>
    </section>
  );
}
