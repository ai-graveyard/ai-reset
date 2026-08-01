# AI Reset database

[Live preview](https://ai-reset.v2ai.org/) ·
[Source repository](https://github.com/ai-graveyard/ai-reset) ·
[MIT License](../LICENSE)

AI Reset uses a single SQLite file. The application creates the parent directory,
enables foreign keys and WAL mode, and applies pending migrations the first time a
database-backed route is opened.

## File location

Set `AI_RESET_DATABASE_PATH` to choose the file location:

```bash
AI_RESET_DATABASE_PATH=./data/ai-reset.db
```

The Docker image defaults to `/data/ai-reset.db`. The documented `docker run`
command mounts the host's `./data` directory at `/data`, so the database survives
container replacement.

SQLite also creates `ai-reset.db-wal` and `ai-reset.db-shm` beside the main file
while the application is running. Always mount or back up the whole directory,
not only the `.db` file.

## Tables

| Table | Purpose |
| --- | --- |
| `sources` | Configured official accounts, employees, and help centers |
| `source_items` | Original posts or pages collected from a source |
| `events` | Normalized quota reset and limit-change events |
| `event_evidence` | Primary, corroborating, contextual, or contradicting evidence |
| `subscribers` | Email address, confirmation state, language, and timezone |
| `subscriptions` | Per-product notification choices for each subscriber |
| `deliveries` | Recipient, subject, body snapshot, provider ID, and delivery state |
| `review_actions` | Human review and status-change audit trail |
| `schema_migrations` | Applied database migration versions |

The `delivery_history` view joins deliveries to subscribers and events. It is the
quickest way to answer “which user received what?” without writing a multi-table
query:

```sql
SELECT
  recipient_snapshot,
  message_kind,
  subject,
  status,
  event_title_en,
  sent_at
FROM delivery_history
ORDER BY queued_at DESC;
```

Confirmation and unsubscribe URLs are stored as redacted snapshots. The signed
tokens are sent through Resend but are not preserved in the audit body.

Alert deliveries also track `attempt_count` and `next_attempt_at`. A failed alert
is retried at most three times; a queued alert is marked `skipped` if the
subscriber opts out before the worker claims it.

## Public history rules

The homepage `#history` timeline only returns rows from `events` that meet both conditions:

- `published_at` is not null;
- `status` is `confirmed`, `high_confidence`, or `corrected`.

Candidates, rejected events, rumors, subscribers, and delivery details are never
shown on the public page.

Migration 2 adds a small verified baseline archive with five official historical
events from OpenAI and Anthropic. Each seeded event includes its source item,
primary evidence, and review action, and uses a stable ID so the migration can be
applied safely to both existing and new databases.

The homepage summary is intentionally narrower than the full archive: it reads
published `RESET_NOW` events from the last 30 UTC calendar days, buckets them by
day for the reset map, and reports totals for the 30- and 7-day windows from
those same buckets. The timeline underneath lists the six most recent of them.
Migration 3 adds the verified July 10, 2026 Codex reset used by the initial
recent-history view.

## Backups

For a live database in WAL mode, use SQLite's backup command instead of copying
only the main file:

```bash
sqlite3 data/ai-reset.db ".backup 'data/ai-reset-backup.db'"
```

Stop the container before restoring a backup. This application is designed for a
single running container that owns the SQLite file.
