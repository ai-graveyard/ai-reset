# AI Reset Product Plan

[Live preview](https://ai-reset.v2ai.org/) ·
[Source repository](https://github.com/ai-graveyard/ai-reset) ·
[MIT License](../LICENSE)

## 1. Problem

Subscription products such as Codex and Claude Code sometimes grant users unexpected value outside their normal quota cycle:

- resetting usage limits across one or more plans;
- temporarily doubling included usage;
- changing peak-hour or weekly-limit behavior;
- issuing free, promotional, or banked resets.

These announcements often appear first on X through an official product account or an employee responsible for the product. Users who miss the post may not discover the extra quota until the benefit has partly expired.

AI Reset turns those scattered announcements into timely, scoped email alerts.

## 2. Product positioning

### One-line description

AI Reset alerts developers when AI coding tools reset or temporarily increase subscription usage limits.

### Tagline

> Never miss a free AI quota reset.

### Chinese description

> Codex、Claude Code 免费额度重置与临时加量提醒。

### What AI Reset is

- A public-signal monitoring and notification service.
- A source-verification and event-classification system.
- A low-friction subscription product that only needs an email address.

### What AI Reset is not

- It is not a personal quota dashboard.
- It does not access ChatGPT or Claude credentials, cookies, session tokens, or private usage pages.
- It does not promise to detect each user's routine five-hour or weekly reset.
- It does not treat API rate-limit resets as subscription-plan resets.
- It does not send unverified community rumors as confirmed alerts.

## 3. Target users

Primary users:

- developers who regularly hit Codex or Claude Code subscription limits;
- indie hackers using AI coding tools for concentrated work sessions;
- teams that want to take advantage of temporary quota promotions;
- users subscribed to multiple AI coding products who do not monitor X continuously.

## 4. MVP user experience

### Subscription flow

1. User opens the landing page.
2. User selects `Codex`, `Claude Code`, or both.
3. User enters an email address.
4. User chooses English or Chinese and confirms their timezone.
5. User confirms the double-opt-in email.
6. User receives alerts only for selected products.

No provider login is required.

### Alert example

Subject:

> Codex usage limits reset across all plans

Body:

> A Codex product lead has confirmed that usage limits were reset across all plans.
>
> Event: Immediate quota reset  
> Applies to: All Codex subscription plans  
> Announced: 2026-03-26  
> Confidence: High  
> Source: View the original X post

Chinese subject:

> Codex 全套餐额度已重置

The email must distinguish between `confirmed`, `high confidence`, and `under verification`. MVP emails should only be sent for the first two levels.

## 5. Monitored sources

### Codex

Official sources:

- [@OpenAI](https://x.com/OpenAI)
- [@OpenAIDevs](https://x.com/OpenAIDevs)
- [OpenAI Help Center](https://help.openai.com/en/collections/14937394-codex)

Responsible product voices:

- [@thsottiaux](https://x.com/thsottiaux) — profile identifies Codex and ChatGPT at OpenAI.
- [@dkundel](https://x.com/dkundel) — profile identifies OpenAI DevX and Codex; posts are personal opinions and therefore require scope checks.

### Claude Code

Official sources:

- [@AnthropicAI](https://x.com/AnthropicAI)
- [@claudeai](https://x.com/claudeai)
- [Claude Help Center](https://support.claude.com/)

Responsible product voices:

- [@bcherny](https://x.com/bcherny) — profile identifies Claude Code at Anthropic.
- [@trq212](https://x.com/trq212) — Claude Code team announcements and usage-policy details.

### Explicit exclusions

- Community accounts are not authoritative even when their names resemble official products.
- X Trending and Grok-generated summaries are discovery inputs, not confirmation.
- Reposts, screenshots, and quoted posts require resolution to the original author and original post.

The monitored-account registry must be configurable without a deployment. Each account record should include provider, product, authority tier, role evidence, active status, and last verification date.

## 6. Collection strategy

### Recommended production path

Use the official X API rather than scraping rendered X pages.

The X Filtered Stream API supports near-real-time matching and the `from:` operator for specific authors. Keep replies enabled because product leaders often announce quota changes in replies.

Example Codex rule:

```text
(from:OpenAI OR from:OpenAIDevs OR from:thsottiaux OR from:dkundel)
("usage limits" OR "rate limits" OR reset OR doubled OR credits OR quota)
-is:retweet
```

Example Claude rule:

```text
(from:AnthropicAI OR from:claudeai OR from:bcherny OR from:trq212)
("usage limits" OR "session limits" OR "weekly limits" OR reset OR doubled OR credits OR quota)
-is:retweet
```

Do not add `-is:reply`.

Implementation options:

- MVP: poll monitored user timelines at a conservative interval and deduplicate by post ID.
- Near-real-time: maintain a Filtered Stream connection.
- Enterprise: use Filtered Stream webhook delivery.

Rendered-page scraping may be used as a temporary fallback, but it is not the primary production dependency because markup, login requirements, anti-bot behavior, and platform policies can change.

### Official-page confirmation

When an X post links to a provider help-center article, fetch and preserve the official page as corroborating evidence. Official pages may lag the social announcement, so they should strengthen an alert rather than block a clear first-party reset announcement indefinitely.

## 7. Detection and classification

### Candidate generation

A post becomes a candidate when it:

- comes from a monitored account; and
- contains quota-related language or links to a known usage-limit page.

Candidate generation should favor recall. Sending an email should favor precision.

### Normalized event schema

```json
{
  "provider": "openai",
  "product": "codex",
  "event_type": "RESET_NOW",
  "status": "confirmed",
  "plans": ["free", "go", "plus", "pro", "business"],
  "regions": ["global"],
  "starts_at": "2026-03-26T00:00:00Z",
  "ends_at": null,
  "session_limit_changed": true,
  "weekly_limit_changed": true,
  "summary": "Codex usage limits were reset across all plans.",
  "source_url": "https://x.com/example/status/123",
  "source_author": "thsottiaux",
  "source_tier": 2,
  "observed_at": "2026-03-26T00:00:10Z",
  "confidence": 0.96
}
```

The example values are illustrative and must not be treated as a real event.

### Required extraction fields

- provider and product;
- event type;
- affected plans;
- affected regions;
- immediate versus scheduled change;
- start and end times;
- peak-hour or timezone conditions;
- whether session and weekly limits both changed;
- original source URL and author;
- authority tier and confidence;
- evidence text and any linked official page.

### Event definitions

#### `RESET_NOW`

Use only when the source explicitly states that limits have been reset, restored, or replenished. Phrases such as “more usage is coming” are insufficient.

#### `TEMPORARY_INCREASE`

Use for time-bounded increases such as double usage outside peak hours. The notification must include the schedule, end date, timezone, and exclusions.

#### `LIMIT_POLICY_CHANGE`

Use when consumption speed, reset cadence, peak-hour rules, or plan scopes change. An increase and a restriction are both material policy changes.

#### `BANKED_RESET_AVAILABLE`

Use when an eligible user receives or can claim a manual reset. Clearly distinguish availability from automatic application.

#### `RUMOR`

Use when the claim is only present in a screenshot, community summary, ambiguous reply, or deleted/unresolvable quote. Store the candidate, but do not email subscribers.

## 8. Verification rules

### Authority tiers

| Tier | Source | Handling |
| --- | --- | --- |
| 1 | Official help center, official company or product account | Confirm when wording and scope are explicit |
| 2 | Responsible product leader or directly responsible employee | High confidence; validate role and parse scope carefully |
| 3 | Other identifiable employee | Require a second first-party source |
| 4 | Community, media, screenshot, X Trending, or AI summary | Discovery only |

### Automatic-send requirements

An alert may be sent automatically when all conditions are met:

1. Source is tier 1 with explicit wording, or tier 2 with a direct first-person statement.
2. The post resolves to the original author and stable post ID.
3. Event type is not `RUMOR`.
4. Product and affected plan scope are known.
5. Time conditions are either known or explicitly absent.
6. The same event has not already been sent.

### Human-review queue

Send to review instead of email when:

- “limits” are mentioned without saying whether they increased or decreased;
- the post is a reply whose context changes its meaning;
- the post quotes an unavailable original;
- a promotion applies only to certain hours or regions and timezone conversion is uncertain;
- official and employee statements conflict;
- a post was edited after ingestion.

For the initial MVP, retaining a small human-review step is preferable to damaging trust with false positive alerts.

## 9. Notification behavior

### Deduplication key

```text
provider + product + event_type + normalized_scope + starts_at
```

Multiple posts about the same event should update one event record rather than produce multiple emails.

### Delivery timing

- Tier 1 explicit reset: send after a short 60–120 second edit/deletion safety delay.
- Tier 2 explicit reset: send after automated context and scope checks.
- Temporary promotions: send immediately, then optionally send one reminder before expiration.
- Policy changes: send once; do not send expiry reminders unless the old policy returns automatically.

### Alert language

Use precise wording:

- “Officially confirmed” only for tier 1.
- “Confirmed by a Codex/Claude Code product lead” for tier 2.
- Never change “usage doubled during off-peak hours” into “all quota doubled.”
- Never change “a reset is available” into “your quota was reset.”
- Preserve provider uncertainty and stated exceptions.

## 10. Suggested architecture

```text
X API / Official Help Pages
            |
            v
       Source Ingestion
            |
            v
 Candidate Filter + Deduplication
            |
            v
 Event Extraction and Classification
            |
            v
 Authority and Scope Verification
       |                 |
       v                 v
 Auto-approved       Review Queue
       |                 |
       +--------+--------+
                v
         Event Store
                |
                v
      Subscriber Matching
                |
                v
        Email Delivery
```

### Core components

- Source registry: monitored accounts and official pages.
- Ingestion worker: X stream/timeline and help-page retrieval.
- Classifier: event type, scope, dates, and exclusions.
- Verifier: source authority and cross-source checks.
- Review queue: ambiguous events.
- Event store: normalized source evidence and revisions.
- Subscriber store: verified email, products, language, timezone.
- Notification worker: template rendering, deduplication, and delivery.
- Admin interface: sources, candidates, event approval, and delivery history.

### Minimum data model

- `sources`
- `source_items`
- `events`
- `event_evidence`
- `subscribers`
- `subscriptions`
- `deliveries`
- `review_actions`

## 11. Privacy, compliance, and trust

- Collect only the subscriber information needed for delivery.
- Use email double opt-in and one-click unsubscribe.
- Do not collect provider login credentials or private usage data.
- Prefer official APIs and comply with source-platform terms.
- Store the original source URL, author, timestamps, and edit history for every alert.
- Explain that availability can vary by plan, region, workspace, and provider-side rollout.
- Provide a public correction mechanism when an alert is materially wrong.

## 12. MVP milestones

### Phase 0 — Manual validation

- Create the source registry.
- Monitor sources manually for two to four weeks.
- Record historical examples and tune event definitions.
- Draft English and Chinese email templates.
- Measure how often actionable events actually occur.

Exit criterion: enough real events exist to justify an alert product, and the verification rubric produces no obvious false positives.

### Phase 1 — Assisted MVP

- Landing page and double-opt-in subscription.
- Codex and Claude Code topic selection.
- X API ingestion for the initial account list.
- Keyword candidate detection.
- Admin review queue.
- Manual approve-and-send workflow.
- Delivery and unsubscribe tracking.

Exit criterion: alerts can be delivered within ten minutes of a qualifying announcement with reliable scope wording.

### Phase 2 — Automated classification

- Structured event extraction.
- Authority scoring.
- Duplicate-event merging.
- Timezone normalization.
- Auto-send for narrowly defined tier 1 and tier 2 events.
- Expiration reminders for temporary promotions.

Exit criterion: high-confidence events are sent automatically without reducing precision.

### Phase 3 — Product expansion

- Add Cursor, Gemini, Devin, and other subscription AI tools.
- Add optional Telegram, Discord, Slack, RSS, or web push.
- Publish a searchable public event history.
- Add source-health and stale-role monitoring.
- Offer team subscriptions and webhook output.

## 13. Success metrics

Primary metric:

- median time from authoritative announcement to delivered alert.

Guardrail metrics:

- false-positive alert rate;
- correction rate;
- duplicate email rate;
- unsubscribe and spam-complaint rate;
- percentage of alerts with complete plan and time scope;
- source ingestion latency and missed-event rate.

The product should optimize precision before volume. A quiet service that only sends valuable, well-sourced alerts is better than a noisy AI-news feed.

## 14. Open decisions

- Which X API access level is economical for the expected event frequency?
- Should the MVP use continuous stream ingestion or conservative timeline polling?
- Is manual review acceptable for the first version?
- Should the public site show an event archive before email signup?
- Which email provider and sending domain should be used?
- Should temporary-promotion expiry reminders be enabled by default?
- How long should source content and evidence be retained?

## 15. Immediate next steps

1. Verify domain, X handle, and trademark availability for `AI Reset` / `AIReset`.
2. Build the initial monitored-source registry with stable X user IDs.
3. Collect and label 20–50 historical quota-related posts.
4. Test the classifier against `RESET_NOW`, `TEMPORARY_INCREASE`, `LIMIT_POLICY_CHANGE`, and `RUMOR` examples.
5. Choose X API access and an email provider based on expected cost.
6. Implement a review-first MVP before enabling any automatic email sends.
