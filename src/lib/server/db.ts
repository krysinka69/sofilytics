import "server-only";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { guessLeague } from "../leagues";
import { englishPick } from "../picks";

/**
 * One SQLite file holds everything. Amounts are integers in minor units and odds are integers x 10 000,
 * so sums are exact. risk/payout/profit/clv/ev are written by the calculation engine on every save, never by
 * hand: that is what lets the table sort and filter on them without recalculating.
 */
const MIGRATIONS: (string | ((db: DatabaseSync) => void))[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
    is_owner INTEGER NOT NULL DEFAULT 0, settings TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE bankrolls (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, currency TEXT NOT NULL, initial_balance INTEGER NOT NULL DEFAULT 0,
    opened_at INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0, is_demo INTEGER NOT NULL DEFAULT 0,
    UNIQUE (user_id, name)
  ) STRICT;
  CREATE TABLE bookmakers (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE, UNIQUE (user_id, name)
  ) STRICT;
  CREATE TABLE transactions (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bankroll_id INTEGER NOT NULL REFERENCES bankrolls(id) ON DELETE CASCADE,
    bookmaker_id INTEGER REFERENCES bookmakers(id) ON DELETE SET NULL,
    kind TEXT NOT NULL CHECK (kind IN ('deposit','withdrawal','adjustment','transfer')),
    amount INTEGER NOT NULL, at INTEGER NOT NULL, note TEXT,
    transfer_group TEXT
  ) STRICT;
  CREATE INDEX transactions_bankroll ON transactions (bankroll_id, at);
  CREATE TABLE bets (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bankroll_id INTEGER NOT NULL REFERENCES bankrolls(id) ON DELETE CASCADE,
    bookmaker_id INTEGER REFERENCES bookmakers(id) ON DELETE SET NULL,
    placed_at INTEGER NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('single','accumulator','system')),
    side TEXT NOT NULL CHECK (side IN ('back','lay')),
    status TEXT NOT NULL CHECK (status IN ('pending','won','lost','void','half_won','half_lost','cashed_out')),
    sport TEXT, country TEXT, competition TEXT, event TEXT NOT NULL, market TEXT, selection TEXT,
    odds INTEGER NOT NULL CHECK (odds >= 10000), stake INTEGER NOT NULL CHECK (stake >= 0),
    freebet INTEGER NOT NULL DEFAULT 0, live INTEGER NOT NULL DEFAULT 0,
    commission TEXT, bonus INTEGER, cashout INTEGER, payout_override INTEGER, system_sizes TEXT,
    closing_odds INTEGER, probability TEXT, tipster TEXT, category TEXT, notes TEXT,
    risk INTEGER NOT NULL, potential_payout INTEGER NOT NULL, payout INTEGER, profit INTEGER, clv INTEGER, ev INTEGER,
    source TEXT NOT NULL DEFAULT 'manual', external_id TEXT, bax_id TEXT, is_demo INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX bets_user_time ON bets (user_id, placed_at);
  CREATE INDEX bets_bankroll ON bets (bankroll_id, placed_at);
  CREATE INDEX bets_status ON bets (user_id, status, placed_at);
  CREATE INDEX bets_bookmaker ON bets (user_id, bookmaker_id, placed_at);
  CREATE UNIQUE INDEX bets_ticket ON bets (user_id, bookmaker_id, external_id) WHERE external_id IS NOT NULL;
  CREATE INDEX bets_bax ON bets (user_id, bax_id) WHERE bax_id IS NOT NULL;
  CREATE TABLE bet_legs (
    id INTEGER PRIMARY KEY, bet_id INTEGER NOT NULL REFERENCES bets(id) ON DELETE CASCADE, position INTEGER NOT NULL,
    sport TEXT, competition TEXT, event TEXT NOT NULL, market TEXT, selection TEXT,
    odds INTEGER NOT NULL CHECK (odds >= 10000), status TEXT NOT NULL,
    UNIQUE (bet_id, position)
  ) STRICT;
  CREATE TABLE tags (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE, UNIQUE (user_id, name)
  ) STRICT;
  CREATE TABLE bet_tags (
    bet_id INTEGER NOT NULL REFERENCES bets(id) ON DELETE CASCADE, tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (bet_id, tag_id)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX bet_tags_tag ON bet_tags (tag_id);
  CREATE TABLE strategies (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, description TEXT, rules TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (user_id, name)
  ) STRICT;
  CREATE TABLE filter_presets (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, query TEXT NOT NULL, UNIQUE (user_id, name)
  ) STRICT;
  CREATE TABLE sync_state (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, source TEXT NOT NULL, covered_to INTEGER NOT NULL,
    PRIMARY KEY (user_id, source)
  ) STRICT, WITHOUT ROWID;
  `,
  (db) => {
    db.exec(`ALTER TABLE bets ADD COLUMN original TEXT; ALTER TABLE bets ADD COLUMN league_guess INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE bet_legs ADD COLUMN country TEXT; ALTER TABLE bet_legs ADD COLUMN original TEXT; ALTER TABLE bet_legs ADD COLUMN league_guess INTEGER NOT NULL DEFAULT 0;`);
    interface Old { id: number; sport: string | null; country: string | null; competition: string | null; event: string; market: string | null; selection: string | null; source: string }
    // Bets typed in by hand keep their words. Imported ones get English names, and the bookmaker's text moves to `original`.
    const clean = (table: "bets" | "bet_legs", rows: Old[]) => {
      const update = db.prepare(`UPDATE ${table} SET market = ?, selection = ?, original = ?, country = ?, competition = ?, league_guess = ? WHERE id = ?`);
      for (const r of rows) {
        const imported = r.source !== "manual", pick = imported ? englishPick(r) : r, league = r.competition ? null : guessLeague(r.sport, r.event);
        update.run(pick.market, pick.selection, imported && (r.market || r.selection) ? JSON.stringify({ market: r.market, selection: r.selection }) : null,
          r.country ?? league?.country ?? null, r.competition ?? league?.competition ?? null, +!!league?.competition, r.id);
      }
    };
    clean("bets", db.prepare("SELECT id, sport, country, competition, event, market, selection, source FROM bets WHERE type = 'single' AND is_demo = 0").all() as unknown as Old[]);
    clean("bet_legs", db.prepare("SELECT l.id, l.sport, l.country, l.competition, l.event, l.market, l.selection, b.source FROM bet_legs l JOIN bets b ON b.id = l.bet_id WHERE b.is_demo = 0").all() as unknown as Old[]);
    for (const col of ["country", "competition"]) db.exec(`UPDATE bets SET ${col} = (SELECT min(${col}) FROM bet_legs WHERE bet_id = bets.id HAVING count(DISTINCT IFNULL(${col}, '')) = 1) WHERE type <> 'single' AND ${col} IS NULL AND is_demo = 0`);
  },
  // Costs, imports that can be undone, and checks against what is really in the accounts. SQLite can't widen a CHECK, so the table is copied.
  `
  CREATE TABLE transactions_new (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bankroll_id INTEGER NOT NULL REFERENCES bankrolls(id) ON DELETE CASCADE,
    bookmaker_id INTEGER REFERENCES bookmakers(id) ON DELETE SET NULL,
    kind TEXT NOT NULL CHECK (kind IN ('deposit','withdrawal','adjustment','transfer','cost')),
    amount INTEGER NOT NULL, at INTEGER NOT NULL, note TEXT,
    transfer_group TEXT, label TEXT, outside INTEGER NOT NULL DEFAULT 0, batch TEXT, replaced_by TEXT
  ) STRICT;
  INSERT INTO transactions_new (id, user_id, bankroll_id, bookmaker_id, kind, amount, at, note, transfer_group)
    SELECT id, user_id, bankroll_id, bookmaker_id, kind, amount, at, note, transfer_group FROM transactions;
  DROP TABLE transactions;
  ALTER TABLE transactions_new RENAME TO transactions;
  CREATE INDEX transactions_bankroll ON transactions (bankroll_id, at);
  UPDATE transactions SET kind = CASE WHEN amount < 0 THEN 'withdrawal' ELSE 'deposit' END WHERE kind = 'adjustment' AND note LIKE 'Bet-Analytix #%';
  CREATE TABLE balance_checks (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bankroll_id INTEGER NOT NULL REFERENCES bankrolls(id) ON DELETE CASCADE,
    at INTEGER NOT NULL, amount INTEGER NOT NULL, profit INTEGER NOT NULL, batch TEXT
  ) STRICT;
  CREATE INDEX balance_checks_bankroll ON balance_checks (bankroll_id, at);
  `,
  // What was really at a bookmaker, open stakes included, and the profit made there by then. Later bets, deposits and withdrawals move it on.
  `
  CREATE TABLE accounts (
    bankroll_id INTEGER NOT NULL REFERENCES bankrolls(id) ON DELETE CASCADE,
    bookmaker_id INTEGER NOT NULL REFERENCES bookmakers(id) ON DELETE CASCADE,
    at INTEGER NOT NULL, amount INTEGER NOT NULL, profit INTEGER NOT NULL,
    PRIMARY KEY (bankroll_id, bookmaker_id)
  ) STRICT;
  `,
];

export const databaseFile = () => process.env.TRACKER_DB ?? path.join(process.cwd(), "data", "tracker.db");
function open(): DatabaseSync {
  const file = databaseFile();
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;");
  if (file !== ":memory:") chmodSync(file, 0o600);
  const { user_version: version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const step = MIGRATIONS[v];
      if (typeof step === "string") db.exec(step); else step(db);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return db;
}

const store = globalThis as unknown as { __trackerDb?: DatabaseSync };
export function db(): DatabaseSync {
  return (store.__trackerDb ??= open());
}

export type Params = SQLInputValue[];
export const all = <T>(sql: string, ...p: Params) => db().prepare(sql).all(...p) as T[];
export const get = <T>(sql: string, ...p: Params) => db().prepare(sql).get(...p) as T | undefined;
export const run = (sql: string, ...p: Params) => db().prepare(sql).run(...p);

let depth = 0;
/** All or nothing. Nested calls join the outer transaction. */
export function transaction<T>(fn: () => T): T {
  if (depth > 0) return fn();
  db().exec("BEGIN IMMEDIATE");
  depth++;
  try {
    const result = fn();
    db().exec("COMMIT");
    return result;
  } catch (e) {
    db().exec("ROLLBACK");
    throw e;
  } finally {
    depth--;
  }
}
export const marks = (n: number) => Array(n).fill("?").join(",");
