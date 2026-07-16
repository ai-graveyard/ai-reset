"use client";

const THEME_STORAGE_KEY = "ai-reset-theme";
const LANGUAGE_STORAGE_KEY = "ai-reset-language";

function SunIcon() {
  return (
    <svg className="theme-icon theme-icon-sun" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="3.25" />
      <path d="M10 1.75v2M10 16.25v2M1.75 10h2M16.25 10h2M4.17 4.17l1.42 1.42M14.41 14.41l1.42 1.42M15.83 4.17l-1.42 1.42M5.59 14.41l-1.42 1.42" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg className="theme-icon theme-icon-moon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M16.7 12.55A7.2 7.2 0 0 1 7.45 3.3 7.2 7.2 0 1 0 16.7 12.55Z" />
    </svg>
  );
}

export function PreferencesControls({ compact = false }: { compact?: boolean }) {
  function toggleTheme() {
    const root = document.documentElement;
    const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = nextTheme;
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);

    // Keep the browser chrome color in sync; values mirror --paper.
    const themeColor = nextTheme === "dark" ? "#0d0b12" : "#fbf8f2";
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute("content", themeColor);
    });
  }

  function toggleLanguage() {
    const root = document.documentElement;
    const nextLanguage = root.dataset.language === "zh" ? "en" : "zh";
    root.dataset.language = nextLanguage;
    root.lang = nextLanguage === "zh" ? "zh-CN" : "en";
    localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
  }

  return (
    <div className={`preferences-controls ${compact ? "preferences-controls-compact" : ""}`}>
      <button
        className="preference-button theme-toggle"
        type="button"
        onClick={toggleTheme}
        aria-label="Switch color theme / 切换明暗主题"
        title="Switch color theme / 切换明暗主题"
      >
        <SunIcon />
        <MoonIcon />
      </button>
      <button
        className="preference-button language-toggle"
        type="button"
        onClick={toggleLanguage}
        aria-label="Switch language / 切换语言"
        title="Switch language / 切换语言"
      >
        <span className="lang-en" lang="zh-CN">中文</span>
        <span className="lang-zh" lang="en">EN</span>
      </button>
    </div>
  );
}
