export type DatabaseMigration = {
  version: number;
  name: string;
  sql: string;
};

export const databaseMigrations: DatabaseMigration[] = [
  {
    version: 1,
    name: "initial_event_and_delivery_store",
    sql: `
      CREATE TABLE sources (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        product TEXT NOT NULL,
        source_type TEXT NOT NULL CHECK (source_type IN ('official_account', 'employee', 'help_center', 'other')),
        name TEXT NOT NULL,
        handle TEXT,
        url TEXT NOT NULL,
        authority_tier INTEGER NOT NULL CHECK (authority_tier BETWEEN 1 AND 4),
        role_evidence TEXT,
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        last_verified_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE source_items (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
        external_id TEXT,
        url TEXT NOT NULL,
        author TEXT NOT NULL,
        content_text TEXT NOT NULL,
        raw_json TEXT,
        published_at TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        edited_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (source_id, external_id)
      );

      CREATE TABLE events (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        product TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK (event_type IN ('RESET_NOW', 'TEMPORARY_INCREASE', 'LIMIT_POLICY_CHANGE', 'BANKED_RESET_AVAILABLE', 'RUMOR')),
        status TEXT NOT NULL CHECK (status IN ('candidate', 'under_review', 'confirmed', 'high_confidence', 'rejected', 'corrected')),
        title_en TEXT NOT NULL,
        title_zh TEXT NOT NULL,
        summary_en TEXT NOT NULL,
        summary_zh TEXT NOT NULL,
        plans_json TEXT NOT NULL DEFAULT '[]',
        regions_json TEXT NOT NULL DEFAULT '[]',
        starts_at TEXT,
        ends_at TEXT,
        occurred_at TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 1),
        source_url TEXT NOT NULL,
        source_author TEXT NOT NULL,
        published_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE event_evidence (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        source_item_id TEXT REFERENCES source_items(id) ON DELETE SET NULL,
        evidence_kind TEXT NOT NULL CHECK (evidence_kind IN ('primary', 'corroborating', 'context', 'contradicting')),
        source_url TEXT NOT NULL,
        source_author TEXT NOT NULL,
        excerpt TEXT NOT NULL,
        supports_event INTEGER NOT NULL DEFAULT 1 CHECK (supports_event IN (0, 1)),
        created_at TEXT NOT NULL
      );

      CREATE TABLE subscribers (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL COLLATE NOCASE UNIQUE,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'unsubscribed', 'bounced', 'complained')),
        language TEXT NOT NULL DEFAULT 'both' CHECK (language IN ('en', 'zh', 'both')),
        timezone TEXT NOT NULL DEFAULT 'UTC',
        resend_contact_id TEXT,
        confirmed_at TEXT,
        unsubscribed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE subscriptions (
        id TEXT PRIMARY KEY,
        subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        product TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (subscriber_id, product)
      );

      CREATE TABLE deliveries (
        id TEXT PRIMARY KEY,
        event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
        subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE RESTRICT,
        channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email')),
        message_kind TEXT NOT NULL CHECK (message_kind IN ('confirmation', 'welcome', 'alert', 'correction', 'expiry_reminder')),
        recipient_snapshot TEXT NOT NULL,
        subject TEXT NOT NULL,
        content_text TEXT NOT NULL,
        content_html TEXT,
        status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped', 'bounced', 'complained')),
        provider TEXT NOT NULL DEFAULT 'resend',
        provider_message_id TEXT,
        idempotency_key TEXT UNIQUE,
        error_message TEXT,
        queued_at TEXT NOT NULL,
        attempted_at TEXT,
        sent_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE review_actions (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        notes TEXT,
        previous_status TEXT,
        next_status TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX idx_source_items_published_at ON source_items(published_at DESC);
      CREATE INDEX idx_events_public_timeline ON events(published_at, occurred_at DESC);
      CREATE INDEX idx_event_evidence_event_id ON event_evidence(event_id);
      CREATE INDEX idx_subscribers_status ON subscribers(status);
      CREATE INDEX idx_subscriptions_product_enabled ON subscriptions(product, enabled);
      CREATE INDEX idx_deliveries_subscriber_id ON deliveries(subscriber_id, created_at DESC);
      CREATE INDEX idx_deliveries_event_id ON deliveries(event_id, created_at DESC);
      CREATE INDEX idx_deliveries_status ON deliveries(status, queued_at);
      CREATE INDEX idx_review_actions_event_id ON review_actions(event_id, created_at DESC);

      CREATE VIEW delivery_history AS
      SELECT
        deliveries.id,
        deliveries.message_kind,
        deliveries.recipient_snapshot,
        subscribers.email AS current_subscriber_email,
        deliveries.subject,
        deliveries.content_text,
        deliveries.status,
        deliveries.provider,
        deliveries.provider_message_id,
        deliveries.error_message,
        deliveries.queued_at,
        deliveries.attempted_at,
        deliveries.sent_at,
        events.id AS event_id,
        events.product,
        events.event_type,
        events.title_en AS event_title_en,
        events.title_zh AS event_title_zh
      FROM deliveries
      JOIN subscribers ON subscribers.id = deliveries.subscriber_id
      LEFT JOIN events ON events.id = deliveries.event_id;
    `,
  },
  {
    version: 2,
    name: "seed_verified_historical_events",
    sql: `
      INSERT OR IGNORE INTO sources (
        id, provider, product, source_type, name, handle, url,
        authority_tier, role_evidence, active, last_verified_at,
        created_at, updated_at
      ) VALUES
        (
          'history-source-openai-x', 'openai', 'codex', 'official_account',
          'OpenAI on X', '@OpenAI', 'https://x.com/OpenAI', 1, NULL, 1,
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-source-sam-altman-x', 'openai', 'codex', 'employee',
          'Sam Altman on X', '@sama', 'https://x.com/sama', 2,
          'CEO of OpenAI at the time of the announcement.', 1,
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-source-tibo-sottiaux-x', 'openai', 'codex', 'employee',
          'Tibo Sottiaux on X', '@thsottiaux', 'https://x.com/thsottiaux', 2,
          'OpenAI Codex product leader at the time of the announcement.', 1,
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-source-claude-help', 'anthropic', 'claude_code', 'help_center',
          'Claude Help Center', NULL, 'https://support.claude.com/', 1, NULL, 1,
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-source-anthropic-news', 'anthropic', 'claude_code', 'other',
          'Anthropic News', NULL, 'https://www.anthropic.com/news', 1, NULL, 1,
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        );

      INSERT OR IGNORE INTO source_items (
        id, source_id, external_id, url, author, content_text, raw_json,
        published_at, observed_at, edited_at, created_at
      ) VALUES
        (
          'history-item-claude-holiday-2025', 'history-source-claude-help', '13163666',
          'https://support.claude.com/en/articles/13163666-holiday-2025-usage-promotion',
          'Claude Help Center',
          'The official promotion page says eligible individual Pro and Max subscribers received double five-hour and weekly limits from December 25 through December 31, 2025, with weekly caps reset at the start.',
          NULL, '2026-03-16T00:00:00.000Z', '2026-07-17T00:00:00.000Z', NULL,
          '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-item-codex-app-double-limits', 'history-source-openai-x', '2018385568992752059',
          'https://x.com/openai/status/2018385568992752059', 'OpenAI',
          'OpenAI announced a limited Codex App launch promotion that doubled rate limits for Plus, Pro, Business, Enterprise, and Edu plans and opened temporary access for Free and Go.',
          NULL, '2026-02-02T18:06:34.095Z', '2026-07-17T00:00:00.000Z', NULL,
          '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-item-codex-plugins-reset', 'history-source-tibo-sottiaux-x', '2037346989244096581',
          'https://x.com/thsottiaux/status/2037346989244096581', 'Tibo Sottiaux',
          'Tibo Sottiaux announced that Codex usage limits had been reset across all plans so users could try the newly launched plugins.',
          NULL, '2026-03-27T01:52:28.969Z', '2026-07-17T00:00:00.000Z', NULL,
          '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-item-codex-three-million-reset', 'history-source-sam-altman-x', '2041658719839383945',
          'https://x.com/sama/status/2041658719839383945', 'Sam Altman',
          'Sam Altman announced a Codex usage-limit reset at three million weekly users and said resets would repeat at each additional million up to ten million.',
          NULL, '2026-04-07T23:25:45.651Z', '2026-07-17T00:00:00.000Z', NULL,
          '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-item-claude-higher-limits-2026', 'history-source-anthropic-news', 'higher-limits-spacex',
          'https://www.anthropic.com/news/higher-limits-spacex', 'Anthropic',
          'Anthropic announced that Claude Code five-hour limits doubled for Pro, Max, Team, and seat-based Enterprise plans, while peak-hour reductions ended for Pro and Max.',
          NULL, '2026-05-06T00:00:00.000Z', '2026-07-17T00:00:00.000Z', NULL,
          '2026-07-17T00:00:00.000Z'
        );

      INSERT OR IGNORE INTO events (
        id, provider, product, event_type, status,
        title_en, title_zh, summary_en, summary_zh,
        plans_json, regions_json, starts_at, ends_at, occurred_at,
        confidence, source_url, source_author, published_at, created_at, updated_at
      ) VALUES
        (
          'history-event-claude-holiday-2025', 'anthropic', 'claude_code',
          'TEMPORARY_INCREASE', 'confirmed',
          'Claude doubled holiday usage limits for Pro and Max',
          'Claude 假期活动：Pro 与 Max 额度翻倍',
          'Eligible individual subscribers received double five-hour and weekly limits for Claude Code and other Claude products. Weekly caps were reset when the promotion began.',
          '符合条件的个人订阅用户在活动期间获得双倍五小时额度和周额度，覆盖 Claude Code 等产品；活动开始时周额度也已重置。',
          '["pro","max_5x","max_20x"]', '["global"]',
          '2025-12-25T00:00:00.000Z', '2025-12-31T23:59:00.000Z', '2025-12-25T00:00:00.000Z',
          0.99,
          'https://support.claude.com/en/articles/13163666-holiday-2025-usage-promotion',
          'Claude Help Center', '2026-07-17T00:00:00.000Z',
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-event-codex-app-double-limits', 'openai', 'codex',
          'TEMPORARY_INCREASE', 'confirmed',
          'Codex doubled rate limits across paid plans',
          'Codex 全部付费套餐限额翻倍',
          'For a limited Codex App launch promotion, OpenAI doubled rate limits for Plus, Pro, Business, Enterprise, and Edu. Free and Go also received temporary access.',
          '为庆祝 Codex App 上线，OpenAI 在限时活动中将 Plus、Pro、Business、Enterprise 和 Edu 的限额翻倍，Free 与 Go 也临时开放使用。',
          '["plus","pro","business","enterprise","edu"]', '["global"]',
          '2026-02-02T18:06:34.095Z', NULL, '2026-02-02T18:06:34.095Z',
          0.99, 'https://x.com/openai/status/2018385568992752059',
          'OpenAI', '2026-07-17T00:00:00.000Z',
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-event-codex-plugins-reset', 'openai', 'codex',
          'RESET_NOW', 'high_confidence',
          'Codex usage limits reset across all plans',
          'Codex 全套餐使用限额已重置',
          'Codex product leader Tibo Sottiaux said usage limits were reset across all plans so users could try the newly launched plugins.',
          'Codex 产品负责人 Tibo Sottiaux 表示，所有套餐的使用限额均已重置，方便用户体验刚上线的插件。',
          '["all"]', '["global"]', '2026-03-27T01:52:28.969Z', NULL,
          '2026-03-27T01:52:28.969Z', 0.96,
          'https://x.com/thsottiaux/status/2037346989244096581',
          'Tibo Sottiaux (@thsottiaux)', '2026-07-17T00:00:00.000Z',
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-event-codex-three-million-reset', 'openai', 'codex',
          'RESET_NOW', 'high_confidence',
          'Codex usage limits reset at three million weekly users',
          'Codex 周活达 300 万，使用限额再次重置',
          'Sam Altman announced an immediate usage-limit reset and said OpenAI would repeat it at each additional million weekly users up to ten million.',
          'Sam Altman 宣布立即重置 Codex 使用限额，并表示周活每增加 100 万就会再重置一次，直至达到 1000 万。',
          '["all"]', '["global"]', '2026-04-07T23:25:45.651Z', NULL,
          '2026-04-07T23:25:45.651Z', 0.96,
          'https://x.com/sama/status/2041658719839383945',
          'Sam Altman (@sama)', '2026-07-17T00:00:00.000Z',
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-event-claude-higher-limits-2026', 'anthropic', 'claude_code',
          'LIMIT_POLICY_CHANGE', 'confirmed',
          'Claude Code doubled five-hour limits and removed peak-hour reductions',
          'Claude Code 五小时限额翻倍，并取消高峰期限额折扣',
          'Anthropic doubled five-hour limits for Pro, Max, Team, and seat-based Enterprise plans, and removed peak-hour reductions for Pro and Max.',
          'Anthropic 将 Pro、Max、Team 和席位制 Enterprise 的五小时限额翻倍，同时取消 Pro 与 Max 的高峰期限额折扣。',
          '["pro","max","team","enterprise"]', '["global"]',
          '2026-05-06T00:00:00.000Z', NULL, '2026-05-06T00:00:00.000Z',
          0.99, 'https://www.anthropic.com/news/higher-limits-spacex',
          'Anthropic', '2026-07-17T00:00:00.000Z',
          '2026-07-17T00:00:00.000Z', '2026-07-17T00:00:00.000Z'
        );

      INSERT OR IGNORE INTO event_evidence (
        id, event_id, source_item_id, evidence_kind, source_url,
        source_author, excerpt, supports_event, created_at
      ) VALUES
        (
          'history-evidence-claude-holiday-2025', 'history-event-claude-holiday-2025',
          'history-item-claude-holiday-2025', 'primary',
          'https://support.claude.com/en/articles/13163666-holiday-2025-usage-promotion',
          'Claude Help Center',
          '2x increase to your five-hour usage limits; 2x increase to your weekly usage caps.',
          1, '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-evidence-codex-app-double-limits', 'history-event-codex-app-double-limits',
          'history-item-codex-app-double-limits', 'primary',
          'https://x.com/openai/status/2018385568992752059', 'OpenAI',
          'We are doubling rate limits for Plus, Pro, Business, Enterprise, and Edu users.',
          1, '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-evidence-codex-plugins-reset', 'history-event-codex-plugins-reset',
          'history-item-codex-plugins-reset', 'primary',
          'https://x.com/thsottiaux/status/2037346989244096581', 'Tibo Sottiaux',
          'We have reset Codex usage limits across all plans.',
          1, '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-evidence-codex-three-million-reset', 'history-event-codex-three-million-reset',
          'history-item-codex-three-million-reset', 'primary',
          'https://x.com/sama/status/2041658719839383945', 'Sam Altman',
          'To celebrate 3 million weekly Codex users, we are resetting usage limits.',
          1, '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-evidence-claude-higher-limits-2026', 'history-event-claude-higher-limits-2026',
          'history-item-claude-higher-limits-2026', 'primary',
          'https://www.anthropic.com/news/higher-limits-spacex', 'Anthropic',
          'Doubling Claude Code five-hour rate limits and removing the peak-hours reduction.',
          1, '2026-07-17T00:00:00.000Z'
        );

      INSERT OR IGNORE INTO review_actions (
        id, event_id, actor, action, notes, previous_status, next_status, created_at
      ) VALUES
        (
          'history-review-claude-holiday-2025', 'history-event-claude-holiday-2025',
          'historical_import', 'approve_historical_event',
          'Imported from an official help-center source.', 'under_review', 'confirmed',
          '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-review-codex-app-double-limits', 'history-event-codex-app-double-limits',
          'historical_import', 'approve_historical_event',
          'Imported from an official company account.', 'under_review', 'confirmed',
          '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-review-codex-plugins-reset', 'history-event-codex-plugins-reset',
          'historical_import', 'approve_historical_event',
          'Imported from a responsible product leader.', 'under_review', 'high_confidence',
          '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-review-codex-three-million-reset', 'history-event-codex-three-million-reset',
          'historical_import', 'approve_historical_event',
          'Imported from a responsible product leader.', 'under_review', 'high_confidence',
          '2026-07-17T00:00:00.000Z'
        ),
        (
          'history-review-claude-higher-limits-2026', 'history-event-claude-higher-limits-2026',
          'historical_import', 'approve_historical_event',
          'Imported from an official company announcement.', 'under_review', 'confirmed',
          '2026-07-17T00:00:00.000Z'
        );
    `,
  },
  {
    version: 3,
    name: "add_recent_codex_reset",
    sql: `
      INSERT OR IGNORE INTO source_items (
        id, source_id, external_id, url, author, content_text, raw_json,
        published_at, observed_at, edited_at, created_at
      ) VALUES (
        'history-item-codex-work-reset-2026-07-10',
        'history-source-tibo-sottiaux-x',
        '2075641131002700120',
        'https://x.com/thsottiaux/status/2075641131002700120',
        'Tibo Sottiaux',
        'Tibo Sottiaux announced an immediate usage-limit reset across Codex and ChatGPT Work.',
        NULL,
        '2026-07-10T17:59:43.835Z',
        '2026-07-17T00:00:00.000Z',
        NULL,
        '2026-07-17T00:00:00.000Z'
      );

      INSERT OR IGNORE INTO events (
        id, provider, product, event_type, status,
        title_en, title_zh, summary_en, summary_zh,
        plans_json, regions_json, starts_at, ends_at, occurred_at,
        confidence, source_url, source_author, published_at, created_at, updated_at
      ) VALUES (
        'history-event-codex-work-reset-2026-07-10',
        'openai', 'codex', 'RESET_NOW', 'high_confidence',
        'Codex usage limits reset',
        'Codex 使用限额已重置',
        'Usage limits were reset across Codex and ChatGPT Work.',
        'Codex 与 ChatGPT Work 的使用限额已重置。',
        '["all"]', '["global"]',
        '2026-07-10T17:59:43.835Z', NULL, '2026-07-10T17:59:43.835Z',
        0.96,
        'https://x.com/thsottiaux/status/2075641131002700120',
        'Tibo Sottiaux (@thsottiaux)',
        '2026-07-17T00:00:00.000Z',
        '2026-07-17T00:00:00.000Z',
        '2026-07-17T00:00:00.000Z'
      );

      INSERT OR IGNORE INTO event_evidence (
        id, event_id, source_item_id, evidence_kind, source_url,
        source_author, excerpt, supports_event, created_at
      ) VALUES (
        'history-evidence-codex-work-reset-2026-07-10',
        'history-event-codex-work-reset-2026-07-10',
        'history-item-codex-work-reset-2026-07-10',
        'primary',
        'https://x.com/thsottiaux/status/2075641131002700120',
        'Tibo Sottiaux',
        'We have reset usage limits across Codex and ChatGPT Work.',
        1,
        '2026-07-17T00:00:00.000Z'
      );

      INSERT OR IGNORE INTO review_actions (
        id, event_id, actor, action, notes, previous_status, next_status, created_at
      ) VALUES (
        'history-review-codex-work-reset-2026-07-10',
        'history-event-codex-work-reset-2026-07-10',
        'historical_import',
        'approve_historical_event',
        'Imported from a responsible product leader.',
        'under_review',
        'high_confidence',
        '2026-07-17T00:00:00.000Z'
      );
    `,
  },
  {
    version: 4,
    name: "add_ingest_run_log",
    sql: `
      CREATE TABLE ingest_runs (
        id TEXT PRIMARY KEY,
        source_key TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
        discovered_count INTEGER NOT NULL DEFAULT 0,
        published_count INTEGER NOT NULL DEFAULT 0,
        candidate_count INTEGER NOT NULL DEFAULT 0,
        -- Posts left for the next run because this one hit its verification
        -- budget. Expected to be non-zero only while backfilling.
        deferred_count INTEGER NOT NULL DEFAULT 0,
        -- Posts the classifier refused to file. A non-zero value here means
        -- discovery surfaced something the pipeline did not understand, which
        -- is the shape a missed announcement takes.
        dropped_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        started_at TEXT NOT NULL,
        finished_at TEXT
      );

      CREATE INDEX idx_ingest_runs_started_at ON ingest_runs(started_at DESC);
    `,
  },
  {
    version: 5,
    name: "add_delivery_retry_state",
    sql: `
      ALTER TABLE deliveries
        ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;

      ALTER TABLE deliveries
        ADD COLUMN next_attempt_at TEXT;

      CREATE INDEX idx_deliveries_retry_queue
        ON deliveries(message_kind, status, next_attempt_at, queued_at);
    `,
  },
];
