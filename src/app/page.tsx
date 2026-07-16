import { LocalizedText } from "./localized-text";
import { SignupForm } from "./signup-form";
import { SiteNav } from "./site-nav";
import { HistorySection } from "./history-section";

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="m4 9.3 3.1 3.1L14 5.6" />
    </svg>
  );
}

export default function Home() {
  return (
    <main>
      <SiteNav />

      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow">
            <span>01</span>
            <LocalizedText en="QUOTA SIGNALS, VERIFIED" zh="已核验的额度信号" />
          </div>
          <h1>
            <span className="lang-en hero-title-copy" lang="en">
              Never miss a free
              <br />
              AI quota <em>reset.</em>
            </span>
            <span className="lang-zh hero-title-copy" lang="zh-CN">
              别再错过 AI
              <br />
              免费额度<em>重置。</em>
            </span>
          </h1>
          <p className="hero-description">
            <LocalizedText
              en="Timely email alerts when Codex or Claude Code resets limits, temporarily adds usage, or changes a quota policy."
              zh="Codex 或 Claude Code 额度重置、临时加量或规则变化时，第一时间发邮件提醒你。"
            />
          </p>

          <SignupForm />

          <div className="privacy-note">
            <CheckIcon />
            <LocalizedText
              en="No provider login. No private usage data. Unsubscribe anytime."
              zh="无需登录服务商，不读取私人用量数据，随时可以退订。"
            />
          </div>
        </div>

        <aside className="signal-card" aria-label="Example AI Reset alert / AI Reset 提醒示例">
          <div className="signal-card-topline">
            <span className="signal-label">
              <span className="signal-pulse" />
              <LocalizedText en="EXAMPLE ALERT" zh="提醒示例" />
            </span>
            <span className="signal-time"><LocalizedText en="JUST NOW" zh="刚刚" /></span>
          </div>
          <div className="signal-provider">
            <span className="provider-icon">C</span>
            <div>
              <strong>Codex</strong>
              <span>OpenAI</span>
            </div>
            <span className="confidence"><LocalizedText en="CONFIRMED" zh="已确认" /></span>
          </div>
          <div className="signal-content">
            <span className="signal-type"><LocalizedText en="USAGE RESET" zh="额度重置" /></span>
            <h2>
              <LocalizedText
                en="Usage limits reset across eligible plans"
                zh="符合条件的套餐额度已重置"
              />
            </h2>
            <p>
              <LocalizedText
                en="The alert tells you what changed, who is eligible, and links to the original first-party source."
                zh="提醒会说明具体变化、适用人群，并附上第一方原始信息来源。"
              />
            </p>
          </div>
          <div className="signal-footer">
            <span><LocalizedText en="SOURCE VERIFIED" zh="来源已核验" /></span>
            <ArrowIcon />
          </div>
        </aside>
      </section>

      <section className="proof-strip" aria-label="How AI Reset works / AI Reset 工作方式">
        <article>
          <span className="proof-number">01</span>
          <div>
            <h2><LocalizedText en="First-party signals" zh="第一方信号" /></h2>
            <p><LocalizedText en="Official accounts, product leads, and help centers." zh="官方账号、产品负责人和帮助中心。" /></p>
          </div>
        </article>
        <article>
          <span className="proof-number">02</span>
          <div>
            <h2><LocalizedText en="Scope checked" zh="核对适用范围" /></h2>
            <p><LocalizedText en="Plan, region, timing, and confidence before send." zh="发送前核对套餐、地区、时间和可信度。" /></p>
          </div>
        </article>
        <article>
          <span className="proof-number">03</span>
          <div>
            <h2><LocalizedText en="Quiet by design" zh="克制发送" /></h2>
            <p><LocalizedText en="Only useful, verified events. No generic AI news." zh="只发有用且经过核实的事件，不做泛 AI 新闻。" /></p>
          </div>
        </article>
      </section>

      <HistorySection />

      <footer>
        <span>© 2026 AI RESET</span>
        <span>Codex · Claude Code</span>
        <span><LocalizedText en="PRECISION BEFORE VOLUME" zh="准确优先于数量" /></span>
      </footer>
    </main>
  );
}
