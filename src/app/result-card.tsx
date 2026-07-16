import Link from "next/link";
import { LocalizedText } from "./localized-text";
import { PreferencesControls } from "./preferences-controls";

type Translation = {
  en: string;
  zh: string;
};

export function ResultCard({
  success,
  title,
  description,
}: {
  success: boolean;
  title: Translation;
  description: Translation;
}) {
  return (
    <main className="result-page">
      <div className="result-preferences">
        <PreferencesControls compact />
      </div>
      <section className="result-card">
        <span className={`result-icon ${success ? "result-icon-success" : ""}`}>
          {success ? "✓" : "!"}
        </span>
        <p className="result-kicker">AI RESET</p>
        <h1><LocalizedText en={title.en} zh={title.zh} /></h1>
        <p><LocalizedText en={description.en} zh={description.zh} /></p>
        <Link href="/">
          <LocalizedText en="Back to home" zh="返回首页" />
        </Link>
      </section>
    </main>
  );
}
