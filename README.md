<p align="center">
  <img src="public/logo.svg" alt="AI Reset logo" width="108" height="108">
</p>

<h1 align="center">AI Reset</h1>

<p align="center">
  <a href="https://ai-reset.v2ai.org/">Live preview</a> ·
  <a href="https://github.com/ai-graveyard/ai-reset">Source code</a> ·
  <a href="LICENSE">MIT License</a>
</p>

> Never miss a free AI quota reset.

AI Reset monitors public announcements about subscription quota resets, temporary usage increases, and limit-policy changes for AI coding products such as Codex and Claude Code. When an authoritative source confirms a useful quota event, subscribers receive an email alert.

AI Reset does **not** log into user accounts, read private usage data, or predict each user's normal five-hour or weekly reset. It focuses on global events that are publicly announced by official accounts, product leaders, and official help centers.

## Open source

AI Reset is open source under the [MIT License](LICENSE). You may use, copy,
modify, merge, publish, distribute, sublicense, and sell copies of the software,
provided that the copyright notice and license text remain with substantial
copies. The software is provided without warranty; the full license text is the
authoritative source for these terms.

- Source repository: [github.com/ai-graveyard/ai-reset](https://github.com/ai-graveyard/ai-reset)
- Live preview: [ai-reset.v2ai.org](https://ai-reset.v2ai.org/)

## Product promise

Subscribe once and get notified when:

- Codex or Claude Code resets subscription usage limits.
- A provider temporarily doubles or increases included usage.
- A new free or banked reset becomes available.
- Five-hour, weekly, peak-hour, or plan-specific limit rules materially change.

Every alert should answer four questions:

1. What changed?
2. Who is eligible?
3. When does it start and end?
4. Where is the original announcement?

## Initial scope

- Products: Codex and Claude Code.
- Channel: email.
- Sources: X posts and official help-center pages.
- Languages: English source ingestion; English and Chinese alerts.
- User inputs: email address, product subscriptions, preferred language, and timezone.

## Source policy

AI Reset ranks sources before sending an alert:

1. Official help center or company account: confirmed.
2. Direct statement from a responsible product employee: high-confidence confirmation.
3. Other employee statement: requires corroboration.
4. Community post, screenshot, quote, or trending summary: discovery signal only.

Community accounts must never trigger an alert by themselves.

## Event types

- `RESET_NOW`: included quota has been reset now.
- `TEMPORARY_INCREASE`: usage is increased for a stated period or schedule.
- `LIMIT_POLICY_CHANGE`: reset windows or consumption rules changed.
- `BANKED_RESET_AVAILABLE`: users can claim or use a free reset.
- `RUMOR`: insufficiently verified; do not notify.

## Subscription flow

The landing page now accepts a single email address. AI Reset then:

1. sends a signed confirmation link that expires after 24 hours;
2. confirms the subscription when the user presses the button on the
   confirmation page (the link itself has no side effect, so mail scanners
   that prefetch URLs cannot subscribe or unsubscribe anyone);
3. creates or reactivates the confirmed address in Resend Contacts;
4. optionally adds the contact to a configured Resend Segment;
5. sends a welcome email with a signed unsubscribe link and RFC 8058
   `List-Unsubscribe` one-click headers.

Confirmed subscribers receive alerts for both Codex and Claude Code by default. No
provider login, language picker, timezone, or private quota data is required.

The homepage includes a paginated `#history` timeline of published, verified
events. Candidate events and subscriber delivery data remain private.

## Local database

AI Reset stores events, sources, evidence, subscribers, product subscriptions,
review actions, and email delivery history in SQLite. The default development
file is `./data/ai-reset.db`; override it with `AI_RESET_DATABASE_PATH`.

The database is created and migrated automatically on first use. Email
confirmation, welcome, and future alert deliveries retain an audit snapshot with
the recipient, subject, redacted body, delivery status, and Resend message ID.
See [docs/DATABASE.md](docs/DATABASE.md) for the schema and audit queries.

### Local setup

Copy `.env.example` to `.env.local` and configure:

- `AI_RESET_SITE_URL`: the public site origin, without a trailing slash;
- `AI_RESET_PORT`: host port used by Docker; defaults to `30040`;
- `AI_RESET_TOKEN_SECRET`: a random secret containing at least 32 characters;
- `RESEND_API_KEY`: a Resend API key with full access to email and contacts;
- `AI_RESET_FROM_EMAIL`: a sender on a domain verified in Resend;
- `RESEND_SEGMENT_ID`: optional segment for AI Reset subscribers.
- `AI_RESET_DATABASE_PATH`: SQLite file path; defaults to `./data/ai-reset.db`.

Then run:

```bash
pnpm dev
```

For local UI testing without sending mail, the form will render normally, but a
submission returns a configuration error until the required environment variables are set.

### Docker deployment

Copy `.env.example` to `.env`, set the required secrets, and run:

```bash
AI_RESET_PORT=30040

docker build \
  --build-arg AI_RESET_SITE_URL=https://ai-reset.v2ai.org \
  -t ai-reset:latest .

mkdir -p data
docker run --rm --user root \
  -v "$(pwd)/data:/data" \
  ai-reset:latest chown -R 1001:1001 /data

docker run -d \
  --name ai-reset \
  --restart unless-stopped \
  --env-file .env \
  -e AI_RESET_DATABASE_PATH=/data/ai-reset.db \
  -p "${AI_RESET_PORT}:3000" \
  -v "$(pwd)/data:/data" \
  ai-reset:latest
```

The application only needs this one container. Keep the bind-mounted `./data`
directory when updating or replacing it; the directory contains the SQLite
database and WAL files. The container listens on port `3000`; the host port is
configured with `AI_RESET_PORT` and defaults to `30040`.

To back up the database, do not copy the files directly while the app is
running — WAL mode can leave the copy inconsistent. Use SQLite's online backup
instead:

```bash
sqlite3 ./data/ai-reset.db ".backup ./backups/ai-reset-$(date +%F).db"
```

See [docs/PRODUCT_PLAN.md](docs/PRODUCT_PLAN.md) for the full product and alert-verification proposal.

### Automatic deployment

The `Deploy` GitHub Actions workflow deploys every push to `main` to the
production server over SSH. It can also be started manually with **Run workflow**.

Configure these GitHub Actions repository secrets:

- `EC2_HOST`: server hostname or IP address;
- `EC2_PORT`: SSH port, usually `22`;
- `EC2_USER`: SSH user;
- `EC2_SSH_KEY`: private key used to connect to the server;
- `EC2_KNOWN_HOSTS`: the server's complete `known_hosts` entry;
- `DEPLOY_PATH`: absolute path of the server-side repository checkout.

Prepare the server once before enabling automatic deployment:

```bash
git clone git@github.com:ai-graveyard/ai-reset.git /srv/ai-reset
cd /srv/ai-reset
cp .env.example .env
# Fill in the production values in .env, then run the first deployment.
make deploy-ci
```

Set `DEPLOY_PATH` to the checkout path used above. The server must have GitHub
read access, Docker, and GNU Make installed. Deployments build and replace the
single `ai-reset` container, keep the SQLite database in `./data`, and wait for
the new container to become healthy. If startup fails, the deployment prints
the container logs and restores the previous container.
