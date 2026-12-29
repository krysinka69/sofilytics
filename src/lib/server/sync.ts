import "server-only";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { all, get, run } from "./db";
import { assertOwned } from "./bets";
import { UserError, type User } from "./auth";
import { ingestBax, ingestBookmaker, type BaxNames, type BaxRow, type BridgeBet, type BridgeResult, type Report } from "./ingest";
import { onlineChanged } from "./online";
import { SYNC_SOURCES, type SyncSource } from "../bookmakers";

export interface SourceState { key: SyncSource; name: string; state: "waiting" | "reading" | "login" | "done" | "skipped" | "failed"; from: number | null; message?: string; loginHint?: string; warnings: string[]; skipped: { ticket_id: string; reason: string }[]; report?: Report }
export interface SyncJob { id: number; userId: number; running: boolean; startedAt: number; finishedAt: number | null; error: string | null; sources: SourceState[] }

const store = globalThis as unknown as { __sync?: { job: SyncJob; child: ChildProcess } };
const BAX_DIR = process.env.BAX_DIR ?? path.resolve(process.cwd(), "..");
const python = () => path.join(BAX_DIR, ".venv", "bin", "python");
const DAY = 86_400_000;

const list = (dir: string) => { try { return readdirSync(dir); } catch { return []; } };
/** betano.py opens Google Chrome, or else the Chromium that Playwright can install. */
const hasBrowser = () => { const dir = path.join(homedir(), "Library/Caches/ms-playwright"); return process.platform !== "darwin" || existsSync("/Applications/Google Chrome.app") || list(dir).some((n) => n.startsWith("chromium-") && existsSync(path.join(dir, n, "INSTALLATION_COMPLETE"))); };

/** What reading from accounts still lacks on this computer. pip writes RECORD last, so an install that is still running doesn't count. */
export function syncLacks(dir = BAX_DIR, browser = hasBrowser()): "files" | "windows" | "python" | null {
  if (!existsSync(path.join(dir, "betano.py"))) return "files";
  if (process.platform === "win32") return "windows";
  const lib = path.join(dir, ".venv", "lib");
  const installed = list(lib).some((v) => list(path.join(lib, v, "site-packages")).some((n) => /^playwright-.*\.dist-info$/.test(n) && existsSync(path.join(lib, v, "site-packages", n, "RECORD"))));
  return installed && browser && existsSync(path.join(dir, ".venv", "bin", "python")) ? null : "python";
}

/** Up to when a source is known to be complete, and where the next read starts. */
export function coverage(userId: number, key: SyncSource, now = Date.now()): { base: number; from: number; stale: number } {
  const covered = get<{ covered_to: number }>("SELECT covered_to FROM sync_state WHERE user_id = ? AND source = ?", userId, key)?.covered_to;
  const name = SYNC_SOURCES.find((s) => s[0] === key)![1], mine = "FROM bets b JOIN bookmakers m ON m.id = b.bookmaker_id WHERE b.user_id = ? AND m.name = ? AND b.is_demo = 0";
  // Before the first read, go by the newest bet from any origin, so nothing is missed between an imported file and today.
  const base = covered ?? get<{ at: number | null }>(`SELECT max(b.placed_at) AS at ${mine}`, userId, name)?.at ?? now - 29 * DAY;
  const pending = `${mine} AND b.status = 'pending' AND b.placed_at`;
  const open = get<{ at: number | null }>(`SELECT min(b.placed_at) AS at ${pending} >= ?`, userId, name, now - 90 * DAY)?.at;
  const stale = get<{ n: number }>(`SELECT count(*) AS n ${pending} < ?`, userId, name, now - 90 * DAY)!.n;
  return { base, stale, from: Math.max(Math.min(base - DAY, open ? open - DAY / 24 : Infinity), now - 365 * DAY) };
}
/** A read that starts after `base` or came back incomplete leaves a gap, so the mark stays and the next read closes it. */
export function markCovered(userId: number, key: SyncSource, base: number, from: number, to: number, complete: boolean) {
  run("INSERT INTO sync_state VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET covered_to = max(covered_to, excluded.covered_to)", userId, key, complete && from <= base ? to : base);
}

export function startSync(user: User, keys: SyncSource[], bankrollId: number, days: number | null): SyncJob {
  if (!user.isOwner) throw new UserError("Only the first account on this computer can read the saved bookmaker sessions.", 403);
  if (syncLacks()) throw new UserError("Reading from your accounts isn't set up on this computer yet. Close this window and press Sync bets to see how.");
  if (store.__sync?.job.running) throw new UserError("A sync is already running.", 409);
  assertOwned(user.id, "bankrolls", bankrollId);
  const now = Date.now(), bases = new Map<SyncSource, number>();
  const sources: SourceState[] = SYNC_SOURCES.filter(([k]) => keys.includes(k)).map(([key, name]) => {
    if (key === "bax") return { key, name, state: "waiting", from: null, warnings: [], skipped: [] };
    const c = coverage(user.id, key, now), from = days ? now - days * DAY : c.from;
    bases.set(key, c.base);
    const note = c.stale && from > now - 91 * DAY ? `${c.stale} open ${c.stale === 1 ? "bet is" : "bets are"} older than 90 days and not looked up. Choose Last year to check them.` : undefined;
    return { key, name, state: "waiting", from, message: note, warnings: [], skipped: [] };
  });
  const job: SyncJob = { id: now, userId: user.id, running: true, startedAt: now, finishedAt: null, error: null, sources };
  const child = spawn(python(), [path.join(process.cwd(), "sync_bridge.py"), JSON.stringify({ sources: sources.map((s) => ({ key: s.key, from: s.from })) })],
    { cwd: BAX_DIR, detached: true, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, BAX_DIR, PYTHONUNBUFFERED: "1", NO_COLOR: "1" } });
  store.__sync = { job, child };
  let log = "";
  child.stderr!.on("data", (d) => { log = (log + d).slice(-4000); });
  child.stdin!.on("error", () => {});
  child.on("error", (e) => finish(job, `Python could not be started: ${e.message}`));
  createInterface({ input: child.stdout! }).on("line", (line) => {
    let event: Event | undefined;
    try { onEvent(user, job, bankrollId, bases, event = JSON.parse(line) as Event); }
    catch (e) { console.error("sync:", e); const s = job.sources.find((x) => x.key === event?.source); if (s) { s.state = "failed"; s.message = `Its bets could not be saved: ${(e as Error).message}`; } }
  });
  child.on("close", (code) => {
    if (job.running) finish(job, code === 0 ? null : `The reader stopped unexpectedly.${log ? " " + log.trim().split("\n").at(-1) : ""}`);
  });
  return job;
}

type Event = { event: string; source: SyncSource | null; message?: string; rows?: BaxRow[]; names?: Record<string, Record<string, string>>; bets?: BridgeBet[]; results?: Record<string, BridgeResult>; open?: string[]; warnings?: string[]; skipped?: SourceState["skipped"]; to?: number };
function onEvent(user: User, job: SyncJob, bankrollId: number, bases: Map<SyncSource, number>, e: Event) {
  if (!job.running) return;
  if (e.event === "done") return finish(job, null);
  if (e.event === "error") return finish(job, e.message ?? "The reader failed.");
  const s = job.sources.find((x) => x.key === e.source);
  if (!s) return;
  switch (e.event) {
    case "reading": s.state = "reading"; break;
    case "login": s.state = "login"; s.loginHint = e.message; break;
    case "skipped": s.state = "skipped"; break;
    case "failed": s.state = "failed"; s.message = e.message; break;
    case "bax": {
      const n = e.names ?? {};
      const names: BaxNames = { bookmakers: n.bookmakers ?? {}, sports: n.sports ?? {}, markets: n.bet_types ?? {}, competitions: n.competitions ?? {}, categories: n.categories ?? {}, tipsters: n.tipsters ?? {} };
      s.report = ingestBax(user, bankrollId, e.rows ?? [], names); s.state = "done"; break;
    }
    case "bookmaker":
      s.report = ingestBookmaker(user, s.name, bankrollId, { bets: e.bets ?? [], results: e.results ?? {}, open: e.open ?? [] });
      s.warnings = e.warnings ?? []; s.skipped = e.skipped ?? []; s.state = "done";
      markCovered(user.id, s.key, bases.get(s.key)!, s.from!, e.to ?? job.startedAt, !s.warnings.length);
  }
}
function finish(job: SyncJob, error: string | null) {
  job.running = false; job.error = error; job.finishedAt = Date.now();
  for (const s of job.sources) if (["waiting", "reading", "login"].includes(s.state)) { s.state = "failed"; s.message = error ?? "Not read."; }
  onlineChanged();
}
export function answerSync(user: User, action: "continue" | "skip" | "cancel", source?: SyncSource) {
  const s = store.__sync;
  if (!s?.job.running || s.job.userId !== user.id) throw new UserError("No sync is running.", 409);
  if (action === "cancel") {
    finish(s.job, "Stopped. Everything read before that is saved.");
    try { process.kill(-s.child.pid!, "SIGTERM"); } catch { s.child.kill(); }
    return;
  }
  const waiting = s.job.sources.find((x) => x.state === "login" && x.key === source);
  if (!waiting) throw new UserError("No sign-in is waiting.", 409);
  waiting.state = "reading";
  s.child.stdin!.write(JSON.stringify({ source, answer: action === "skip" ? "skip" : "" }) + "\n");
}
export function syncStatus(user: User) {
  const job = store.__sync?.job, lacks = syncLacks();
  return {
    available: !lacks && user.isOwner, isOwner: user.isOwner, setup: lacks && user.isOwner ? { lacks, dir: BAX_DIR, browser: hasBrowser() } : null,
    job: job && job.userId === user.id ? job : null,
    last: all<{ source: string; covered_to: number }>("SELECT source, covered_to FROM sync_state WHERE user_id = ?", user.id),
  };
}
