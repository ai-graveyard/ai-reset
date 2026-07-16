import Link from "next/link";
import { LocalizedText } from "./localized-text";
import { PreferencesControls } from "./preferences-controls";

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 48 48" aria-hidden="true">
      <rect x="1.5" y="1.5" width="45" height="45" fill="var(--yellow)" stroke="var(--black)" strokeWidth="3" />
      <g transform="rotate(12 24 24)">
        <path
          d="M 34.83 17.75 A 12.5 12.5 0 1 1 24 11.5"
          fill="none"
          stroke="var(--black)"
          strokeWidth="4.4"
          strokeLinecap="square"
        />
        <polygon points="21.8,6.4 30.5,11.5 21.8,16.6" fill="var(--black)" />
      </g>
      <path
        d="M 26.6 15.5 L 18.5 26.1 L 23 26.1 L 21.4 32.5 L 29.5 21.9 L 25 21.9 Z"
        fill="var(--pink)"
        stroke="var(--black)"
        strokeWidth="2"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

export function SiteNav() {
  return (
    <nav className="site-nav" aria-label="Primary navigation / 主导航">
      <Link className="brand" href="/#top" aria-label="AI Reset home / 首页">
        <BrandMark />
        <span>AI RESET</span>
      </Link>
      <div className="nav-actions">
        <Link className="history-link" href="/#history">
          <LocalizedText en="HISTORY" zh="历史记录" />
        </Link>
        <div className="monitoring-status">
          <span className="status-dot" />
          <LocalizedText en="Monitoring live" zh="实时监控中" />
        </div>
        <PreferencesControls />
      </div>
    </nav>
  );
}
