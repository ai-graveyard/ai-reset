import { LocalizedText } from "./localized-text";

const repositoryUrl = "https://github.com/ai-graveyard/ai-reset";
const licenseUrl = `${repositoryUrl}/blob/main/LICENSE`;

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <span>© 2026 AI RESET</span>
      <a href={repositoryUrl} target="_blank" rel="noreferrer">
        <LocalizedText en="OPEN SOURCE ON GITHUB ↗" zh="在 GITHUB 查看源码 ↗" />
      </a>
      <a href={licenseUrl} target="_blank" rel="noreferrer">
        MIT LICENSE ↗
      </a>
    </footer>
  );
}
