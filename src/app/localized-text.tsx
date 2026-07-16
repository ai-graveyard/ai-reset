export function LocalizedText({ en, zh }: { en: string; zh: string }) {
  return (
    <>
      <span className="lang-en" lang="en">
        {en}
      </span>
      <span className="lang-zh" lang="zh-CN">
        {zh}
      </span>
    </>
  );
}
