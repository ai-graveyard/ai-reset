import { Suspense } from "react";
import { connection } from "next/server";
import {
  getRecentResetSummary,
  RESET_MAP_DAYS,
  RESET_RECENT_DAYS,
  type RecentResetEvent,
  type ResetMapDay,
} from "@/lib/db/repository";
import { LocalizedText } from "./localized-text";

const DISPLAY_TIME_ZONE = "Asia/Shanghai";
const DISPLAY_TIME_ZONE_LABEL = "UTC+8";

// Monday-first, matching the weekday header row of the reset map.
const WEEKDAYS = [
  { en: "M", zh: "一" },
  { en: "T", zh: "二" },
  { en: "W", zh: "三" },
  { en: "T", zh: "四" },
  { en: "F", zh: "五" },
  { en: "S", zh: "六" },
  { en: "S", zh: "日" },
];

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

function productDetails(product: string) {
  if (product.toLowerCase().includes("claude")) {
    return { label: "Claude Code", className: "is-claude", mark: "CC" };
  }

  return { label: "Codex", className: "is-codex", mark: "CX" };
}

// "7/10" for the first cell of the map and every 1st of a month, "10" otherwise —
// numeric on purpose so one label reads the same in both languages.
function mapDayLabel(date: Date, isFirstCell: boolean) {
  const dayOfMonth = date.getUTCDate();

  return dayOfMonth === 1 || isFirstCell
    ? `${date.getUTCMonth() + 1}/${dayOfMonth}`
    : `${dayOfMonth}`;
}

function mapRangeLabel(days: ResetMapDay[]) {
  if (days.length === 0) {
    return "";
  }

  const asLabel = (value: string) => {
    const date = new Date(value);
    return `${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
  };

  return `${asLabel(days[0].date)} – ${asLabel(days[days.length - 1].date)}`;
}

function ResetMapDayCell({
  day,
  isFirstCell,
  isRecent,
  isToday,
}: {
  day: ResetMapDay;
  isFirstCell: boolean;
  isRecent: boolean;
  isToday: boolean;
}) {
  const date = new Date(day.date);
  const products = day.products.map(productDetails);
  const className = [
    "reset-day",
    day.count > 0 ? "has-reset" : "",
    products.length === 1 ? products[0].className : "",
    products.length > 1 ? "is-mixed" : "",
    isRecent ? "is-recent" : "",
    isToday ? "is-today" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li className={className}>
      <span className="reset-day-date">{mapDayLabel(date, isFirstCell)}</span>

      {day.count > 0 ? (
        <span className="reset-day-marks">
          {products.map((product) => (
            <span key={product.mark} className="reset-day-mark">
              {product.mark}
            </span>
          ))}
          {day.count > 1 ? <span className="reset-day-count">×{day.count}</span> : null}
          <span className="sr-only">
            <LocalizedText
              en={`${products.map((product) => product.label).join(" + ")} reset ×${day.count}`}
              zh={`${products.map((product) => product.label).join(" + ")} 重置 ${day.count} 次`}
            />
          </span>
        </span>
      ) : (
        isToday && (
          <span className="reset-day-today">
            <LocalizedText en="TODAY" zh="今天" />
          </span>
        )
      )}
    </li>
  );
}

function ResetMap({ days }: { days: ResetMapDay[] }) {
  // Pad the grid so every column is one weekday, Monday first.
  const leadingBlanks = days.length > 0 ? (new Date(days[0].date).getUTCDay() + 6) % 7 : 0;
  const firstRecentIndex = days.length - RESET_RECENT_DAYS;

  return (
    <div className="reset-map">
      <div className="reset-map-topline">
        <span className="reset-map-title">
          <LocalizedText en={`LAST ${RESET_MAP_DAYS} DAYS`} zh={`近 ${RESET_MAP_DAYS} 天`} />
        </span>
        <span className="reset-map-range">
          {mapRangeLabel(days)} · {DISPLAY_TIME_ZONE_LABEL}
        </span>
      </div>

      <div className="reset-map-weekdays" aria-hidden="true">
        {WEEKDAYS.map((weekday, index) => (
          <span key={index}>
            <LocalizedText en={weekday.en} zh={weekday.zh} />
          </span>
        ))}
      </div>

      <ol className="reset-map-grid">
        {Array.from({ length: leadingBlanks }, (_, index) => (
          <li key={`blank-${index}`} className="reset-day is-blank" aria-hidden="true" />
        ))}
        {days.map((day, index) => (
          <ResetMapDayCell
            key={day.date}
            day={day}
            isFirstCell={index === 0}
            isRecent={index >= firstRecentIndex}
            isToday={index === days.length - 1}
          />
        ))}
      </ol>

      <ul className="reset-map-legend">
        <li>
          <span className="legend-swatch is-codex" aria-hidden="true" />
          Codex
        </li>
        <li>
          <span className="legend-swatch is-claude" aria-hidden="true" />
          Claude Code
        </li>
        <li>
          <span className="legend-swatch is-recent" aria-hidden="true" />
          <LocalizedText en={`LAST ${RESET_RECENT_DAYS} DAYS`} zh={`近 ${RESET_RECENT_DAYS} 天`} />
        </li>
      </ul>
    </div>
  );
}

function ResetEvent({ event }: { event: RecentResetEvent }) {
  const product = productDetails(event.product);

  return (
    <article className="timeline-event">
      <time className="timeline-time" dateTime={event.occurred_at}>
        <strong className="timeline-date">
          <span className="lang-en" lang="en">{formatDate(event.occurred_at, "en-US")}</span>
          <span className="lang-zh" lang="zh-CN">{formatDate(event.occurred_at, "zh-CN")}</span>
        </strong>
        <span className="timeline-clock">{formatTime(event.occurred_at)}</span>
        <small>{DISPLAY_TIME_ZONE_LABEL}</small>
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
        <span>
          <LocalizedText
            en={`RESETS · LAST ${RESET_RECENT_DAYS} DAYS`}
            zh={`次重置 · 近 ${RESET_RECENT_DAYS} 天`}
          />
        </span>
      </div>
      <div>
        <strong>{thirtyDayCount}</strong>
        <span>
          <LocalizedText
            en={`RESETS · LAST ${RESET_MAP_DAYS} DAYS`}
            zh={`次重置 · 近 ${RESET_MAP_DAYS} 天`}
          />
        </span>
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
      <div className="history-overview">
        <SummaryStats
          sevenDayCount={result.sevenDayCount}
          thirtyDayCount={result.thirtyDayCount}
        />
        <ResetMap days={result.days} />
      </div>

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
