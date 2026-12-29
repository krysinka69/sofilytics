/**
 * Puts the view-only copy on Cloudflare Pages: the site, and data.bin with an extract of the bets. Anyone with the address can read both.
 *   (nothing)    uploads; the first time it also asks for a Cloudflare sign-in and a name
 *   --auto       what the app runs after a change: asks nothing, and does nothing before the first upload or if neither the bets nor the site changed
 *   --build      only builds it, into online/dist
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, globSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import { build } from "vite";

const here = import.meta.dirname, database = process.env.TRACKER_DB ?? path.join(here, "../data/tracker.db"), stateFile = path.join(path.dirname(database), "online.json");
const wrangler = process.env.ONLINE_WRANGLER ?? path.join(here, "../node_modules/.bin/wrangler"), flag = (name) => process.argv.includes(`--${name}`);
const auto = flag("auto");

/** The project, its address and what was uploaded last. */
let state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : {};
function remember(change) {
  state = { ...state, ...change };
  writeFileSync(`${stateFile}.tmp`, JSON.stringify(state), { mode: 0o600 }); renameSync(`${stateFile}.tmp`, stateFile);
}

/** What the stats need and nothing else, because it becomes public: no email, password, sessions, ticket numbers or notes. */
function extract() {
  const dir = mkdtempSync(path.join(tmpdir(), "sofilytics-")), file = path.join(dir, "copy.db");
  try {
    const live = new DatabaseSync(database, { readOnly: true, timeout: 10_000 });
    live.prepare("VACUUM INTO ?").run(file); live.close();
    const copy = new DatabaseSync(file);
    copy.exec(`PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON;
      DELETE FROM users WHERE id <> (SELECT id FROM users WHERE is_owner = 1);
      UPDATE users SET email = '', password_hash = '';
      DELETE FROM sessions; DELETE FROM sync_state;
      UPDATE bets SET external_id = NULL, bax_id = NULL, original = NULL, notes = NULL;
      UPDATE bet_legs SET original = NULL;
      DELETE FROM transactions WHERE replaced_by IS NOT NULL OR outside = 1;
      CREATE TEMP TABLE moved AS SELECT user_id, bankroll_id, at, sum(amount) AS amount FROM transactions GROUP BY user_id, bankroll_id, at;
      DELETE FROM transactions;
      INSERT INTO transactions (user_id, bankroll_id, kind, amount, at) SELECT user_id, bankroll_id, 'adjustment', amount, at FROM moved;
      DROP TABLE moved; DELETE FROM accounts; UPDATE balance_checks SET batch = NULL;`); // only what the balance line needs: not where, why or how often
    const content = createHash("sha256"), root = path.join(here, "..");
    for (const f of globSync(["src/**/*.*", "online/*.*", "online/{public,shims}/**/*.*", "online/public/_*"], { cwd: root }).sort()) content.update(f).update(readFileSync(path.join(root, f)));
    for (const { name } of copy.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()) {
      content.update(name);
      for (const row of copy.prepare(`SELECT * FROM "${name}"`).iterate()) content.update(JSON.stringify(row));
    }
    copy.exec("CREATE TABLE published (at INTEGER NOT NULL) STRICT");
    copy.prepare("INSERT INTO published VALUES (?)").run(Date.now());
    const { bets, profit } = copy.prepare("SELECT count(*) AS bets, total(profit) / 100 AS profit FROM bets").get();
    copy.exec("VACUUM"); copy.close();
    return { bets, profit, hash: content.digest("hex"), file: readFileSync(file) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
async function make(outDir, data) {
  process.env.NODE_ENV = "production";
  await build({ configFile: path.join(here, "vite.config.mjs"), logLevel: "warn", build: { outDir } });
  writeFileSync(path.join(outDir, "data.bin"), gzipSync(data.file, { level: 9 }));
}

/** Runs Cloudflare's own tool. It keeps the sign-in; this script never sees it. */
function cloudflare(args, { quiet = true, may = false } = {}) {
  const r = spawnSync(wrangler, args, { cwd: path.join(here, ".."), encoding: "utf8", timeout: quiet ? 300_000 : undefined, stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit", env: { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? ""}`, WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" } });
  if (r.status === 0 || may) return r;
  const said = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  if (/not authenticated|wrangler login|CLOUDFLARE_API_TOKEN|authentication error/i.test(said)) throw new Error(`Cloudflare wants you to sign in again. Run this in Terminal: npm --prefix ${path.join(here, "..")} run online`);
  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRE|fetch failed|network/i.test(said)) throw new Error("Cloudflare could not be reached. Check the connection.");
  throw new Error(`Cloudflare refused: ${/ERROR\]?\s*(.+)/.exec(said)?.[1].trim() ?? r.error?.message ?? "no reason given"}`);
}
const projects = () => { const out = cloudflare(["pages", "project", "list", "--json"]).stdout; return JSON.parse(out.slice(out.indexOf("["))); };
function signIn() {
  if (cloudflare(["whoami", "--json"], { may: true }).status === 0) return;
  console.log("\nCloudflare opens in your browser now. Sign in there and allow access; it is limited to Pages projects.");
  cloudflare(["login", "--scopes", "account:read", "--scopes", "user:read", "--scopes", "pages:write"], { quiet: false });
}
async function chooseProject() {
  if (!process.stdin.isTTY) throw new Error("Run this in Terminal to set up the online copy.");
  const taken = new Set(projects().map((p) => p["Project Name"])), line = createInterface({ input: process.stdin, output: process.stdout });
  let name;
  try {
    for (;;) {
      name = (await line.question("\nName for the address, as in name.pages.dev [sofilytics]: ")).trim().toLowerCase() || "sofilytics";
      if (!/^[a-z0-9]([a-z0-9-]{0,56}[a-z0-9])?$/.test(name)) console.log("Use letters without accents, digits and dashes.");
      else if (taken.has(name)) console.log("You already have a Cloudflare project with that name. It is left alone, so choose another.");
      else break;
    }
  } finally { line.close(); }
  cloudflare(["pages", "project", "create", name, "--production-branch", "main", "--force"], { quiet: false });
  // When someone else has the address, Cloudflare adds a few letters to it.
  const domain = projects().find((p) => p["Project Name"] === name)?.["Project Domains"].split(", ").find((d) => d.endsWith(".pages.dev"));
  if (!domain) throw new Error("Cloudflare did not list the new project. Try again in a minute.");
  remember({ project: name, url: `https://${domain}` });
}

async function main() {
  if (auto && !(state.url && state.at)) return;
  if (flag("build")) {
    const data = extract();
    await make(path.join(here, "dist"), data);
    return console.log(`Built online/dist with ${about(data)}.`);
  }
  if (!auto) signIn();
  if (!state.url) await chooseProject();
  const data = extract();
  if (auto && data.hash === state.hash) return;
  const dir = mkdtempSync(path.join(tmpdir(), "sofilytics-site-"));
  try {
    if (!auto) console.log(`\nUploading ${about(data)}.`);
    await make(dir, data);
    cloudflare(["pages", "deploy", dir, "--project-name", state.project, "--branch", "main", "--commit-message", "Update", "--commit-dirty=true"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  remember({ hash: data.hash, at: Date.now() });
  console.log(`Your stats are at ${state.url}`);
}
const about = (d) => `${d.bets.toLocaleString("en-GB")} bets, profit ${d.profit.toLocaleString("en-GB", { minimumFractionDigits: 2 })}`;
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
