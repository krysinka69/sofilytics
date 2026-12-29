import "server-only";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { databaseFile } from "./db";

/** Keeps the view-only copy on Cloudflare Pages up to date. online/publish.mjs does the work and decides whether anything changed. */
const SETTLE = 60_000; // changes often come in a row
const GAP = 10 * 60_000; // Cloudflare allows 500 free uploads a month
const RETRY = 15 * 60_000;
interface Work { timer?: ReturnType<typeof setTimeout>; busy: boolean; again: boolean; error: string | null }
const store = globalThis as unknown as { __online?: Work };
const work = (): Work => (store.__online ??= { busy: false, again: false, error: null });

/** Null until the copy was set up and uploaded once from Terminal. */
function published(): { url: string; at: number } | null {
  const db = databaseFile(), file = path.join(path.dirname(db), "online.json");
  if (db === ":memory:" || !existsSync(file)) return null;
  try { const { url, at } = JSON.parse(readFileSync(file, "utf8")); return url && at ? { url, at } : null; } catch { return null; }
}
export function onlineStatus() {
  const p = published(), w = work();
  return p && { ...p, busy: w.busy, waiting: !!w.timer, error: w.error };
}
/** Something may have changed: uploads soon, but not more often than every ten minutes. */
export function onlineChanged(wait = SETTLE) {
  const p = published(), w = work();
  if (!p) return;
  clearTimeout(w.timer);
  w.timer = setTimeout(uploadOnline, Math.max(wait, p.at + GAP - Date.now()));
  w.timer.unref();
}
export function uploadOnline() {
  const w = work();
  clearTimeout(w.timer); w.timer = undefined;
  if (w.busy) { w.again = true; return; }
  w.busy = true;
  const child = spawn(process.execPath, [path.join(process.cwd(), "online", "publish.mjs"), "--auto"], { stdio: ["ignore", "ignore", "pipe"] });
  let said = "";
  const done = (error: string | null) => {
    if (!w.busy) return;
    w.busy = false; w.error = error;
    if (error) { console.error("online copy:", error); onlineChanged(RETRY); } else if (w.again) onlineChanged();
    w.again = false;
  };
  child.stderr.on("data", (d) => { said = (said + d).slice(-2000); });
  child.on("error", (e) => done(e.message));
  child.on("close", (code) => done(code === 0 ? null : said.trim().split("\n").at(-1) || "The upload stopped unexpectedly."));
}
