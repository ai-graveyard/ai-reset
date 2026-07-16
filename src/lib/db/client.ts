import "server-only";

import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { databaseMigrations } from "./migrations";

declare global {
  var aiResetDatabase: Database.Database | undefined;
}

function databasePath() {
  const configured = process.env.AI_RESET_DATABASE_PATH?.trim();
  return configured || path.join(process.cwd(), "data", "ai-reset.db");
}

function migrate(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    database
      .prepare("SELECT version FROM schema_migrations")
      .all()
      .map((row) => (row as { version: number }).version),
  );
  const recordMigration = database.prepare(
    "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
  );

  for (const migration of databaseMigrations) {
    if (applied.has(migration.version)) {
      continue;
    }

    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(migration.sql);
      recordMigration.run(migration.version, migration.name, new Date().toISOString());
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }
}

export function getDatabase() {
  if (globalThis.aiResetDatabase) {
    return globalThis.aiResetDatabase;
  }

  const filename = databasePath();
  mkdirSync(path.dirname(filename), { recursive: true });

  const database = new Database(filename);
  database.pragma("foreign_keys = ON");
  database.pragma("journal_mode = WAL");
  database.pragma("synchronous = NORMAL");
  database.pragma("busy_timeout = 5000");
  migrate(database);

  globalThis.aiResetDatabase = database;
  return database;
}
