<p align="center">
  <img src="public/logo.svg" alt="AI Reset logo" width="108" height="108">
</p>

<h1 align="center">AI Reset</h1>

<p align="center">
  <a href="https://ai-reset.v2ai.org/">Live preview</a> ·
  <a href="https://github.com/ai-graveyard/ai-reset">Source code</a> ·
  <a href="LICENSE">MIT License</a>
</p>

<p align="center">
  English · <a href="README.zh-CN.md">中文</a>
</p>

> Never miss a free AI quota reset.

AI Reset monitors public announcements about subscription quota resets, temporary usage increases, and limit-policy changes for AI coding products such as Codex and Claude Code. When an authoritative source confirms a useful quota event, subscribers receive an email alert.

AI Reset does **not** log into user accounts, read private usage data, or predict each user's normal five-hour or weekly reset. It only acts on global events publicly announced by official accounts, product leaders, and official help centers, ranked by [source confidence](docs/PRODUCT_PLAN.md) before an alert goes out.

Subscribing only requires an email address: a signed confirmation link activates the subscription, and a signed one-click unsubscribe link is included in every email. See [docs/PRODUCT_PLAN.md](docs/PRODUCT_PLAN.md) for the full product scope, source policy, and event types.

## Local database

AI Reset stores events, sources, evidence, subscribers, and email delivery history in SQLite. The default development file is `./data/ai-reset.db`, overridable with `AI_RESET_DATABASE_PATH`. It is created and migrated automatically on first use. See [docs/DATABASE.md](docs/DATABASE.md) for the schema and audit queries.

### Local setup

Copy `.env.example` to `.env.local` and configure:

- `AI_RESET_SITE_URL`: the public site origin, without a trailing slash;
- `AI_RESET_PORT`: host port used by Docker; defaults to `30040`;
- `AI_RESET_TOKEN_SECRET`: a random secret containing at least 32 characters;
- `RESEND_API_KEY`: a Resend API key with full access to email and contacts;
- `AI_RESET_FROM_EMAIL`: a sender on a domain verified in Resend;
- `RESEND_SEGMENT_ID`: optional segment for AI Reset subscribers;
- `AI_RESET_DATABASE_PATH`: SQLite file path; defaults to `./data/ai-reset.db`.

Then run:

```bash
pnpm dev
```

Without the required environment variables, the form still renders, but submission returns a configuration error.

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

The app runs in a single container listening on port `3000`, mapped to `AI_RESET_PORT`. Keep the bind-mounted `./data` directory across updates — it holds the SQLite database and WAL files.

To back up the database, don't copy the files directly while the app is running (WAL mode can leave the copy inconsistent); use SQLite's online backup instead:

```bash
sqlite3 ./data/ai-reset.db ".backup ./backups/ai-reset-$(date +%F).db"
```

### Automatic deployment

The `Deploy` GitHub Actions workflow deploys every push to `main` to the production server over SSH, and can also be run manually. It requires these repository secrets: `EC2_HOST`, `EC2_PORT`, `EC2_USER`, `EC2_SSH_KEY`, `EC2_KNOWN_HOSTS`, and `DEPLOY_PATH` (the absolute path of the server-side checkout).

Prepare the server once before enabling automatic deployment:

```bash
git clone git@github.com:ai-graveyard/ai-reset.git /srv/ai-reset
cd /srv/ai-reset
cp .env.example .env
# Fill in the production values in .env, then run the first deployment.
make deploy-ci
```

The server needs GitHub read access, Docker, and GNU Make. Deployments build and replace the single `ai-reset` container, keep the SQLite database in `./data`, and wait for the new container to become healthy — restoring the previous container and printing logs if startup fails.
