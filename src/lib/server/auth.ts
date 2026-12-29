import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { cache } from "react";
import { get, run, transaction } from "./db";
import { settingsSchema, type Settings } from "../settings";
import { DEFAULT_BOOKMAKERS } from "../bookmakers";

const scryptAsync = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const COOKIE = "tracker_session";
const LIFETIME = 180 * 86_400_000;
export interface User { id: number; email: string; isOwner: boolean; settings: Settings }

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

async function hash(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}
async function verify(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":").map((x) => Buffer.from(x, "hex"));
  return timingSafeEqual(await scryptAsync(password, salt, 64), key);
}

export class UserError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const failures = new Map<string, { count: number; until: number }>();
const DUMMY = `${"00".repeat(16)}:${"00".repeat(64)}`;

async function startSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const expires = Date.now() + LIFETIME;
  run("DELETE FROM sessions WHERE expires_at < ?", Date.now());
  run("INSERT INTO sessions VALUES (?, ?, ?)", digest(token), userId, expires);
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "strict", path: "/", expires: new Date(expires) });
}

export async function signUp(email: string, password: string) {
  const passwordHash = await hash(password);
  const id = transaction(() => {
    if (get("SELECT 1 FROM users WHERE email = ?", email)) throw new UserError("An account with this email already exists. Sign in instead.");
    const first = !get("SELECT 1 FROM users LIMIT 1");
    const now = Date.now();
    const userId = Number(run("INSERT INTO users (email, password_hash, is_owner, created_at) VALUES (?, ?, ?, ?)", email, passwordHash, first ? 1 : 0, now).lastInsertRowid);
    for (const name of DEFAULT_BOOKMAKERS) run("INSERT INTO bookmakers (user_id, name) VALUES (?, ?)", userId, name);
    const bankroll = Number(run("INSERT INTO bankrolls (user_id, name, currency, initial_balance, opened_at) VALUES (?, 'Main', 'CZK', 0, ?)", userId, now).lastInsertRowid);
    run("UPDATE users SET settings = ? WHERE id = ?", JSON.stringify(settingsSchema.parse({ defaultBankrollId: bankroll })), userId);
    return userId;
  });
  await startSession(id);
}

export async function signIn(email: string, password: string) {
  const key = email.toLowerCase(), f = failures.get(key);
  if (f && f.count >= 8 && f.until > Date.now()) throw new UserError("Too many failed attempts. Try again in a few minutes.", 429);
  const user = get<{ id: number; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = ?", email);
  const ok = await verify(password, user?.password_hash ?? DUMMY);
  if (!user || !ok) {
    failures.set(key, { count: (f && f.until > Date.now() ? f.count : 0) + 1, until: Date.now() + 300_000 });
    throw new UserError("That email and password don't match an account.", 401);
  }
  failures.delete(key);
  await startSession(user.id);
}

export async function signOut() {
  const jar = await cookies(), token = jar.get(COOKIE)?.value;
  if (token) run("DELETE FROM sessions WHERE token_hash = ?", digest(token));
  jar.delete(COOKIE);
}

export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const row = get<{ id: number; email: string; is_owner: number; settings: string }>(
    "SELECT u.id, u.email, u.is_owner, u.settings FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
    digest(token), Date.now());
  return row ? { id: row.id, email: row.email, isOwner: !!row.is_owner, settings: settingsSchema.parse(JSON.parse(row.settings)) } : null;
});
export const hasUsers = () => !!get("SELECT 1 FROM users LIMIT 1");
