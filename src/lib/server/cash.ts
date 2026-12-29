import "server-only";
import { all, get, run, transaction } from "./db";
import { UserError, type User } from "./auth";
import { bookmakerId } from "./bets";
import { accountsOf, bankrollsOf, bankrollSummary } from "./analytics";
import { toMinor, type Decimal } from "../engine/money";
import { localParts } from "../engine/time";
import { parseCsv } from "../import/csv";
import { COSTS, guessPayee, readCash, type CashRow, type PayeeChoice } from "../import/cash";

const summary = (user: User, id: number) => bankrollSummary(bankrollsOf(user.id).find((b) => b.id === id)!);

/** Notes what is really in the bookmaker accounts. Open stakes are already gone from there, so they are added back. */
export function checkBalance(user: User, bankrollId: number, inAccounts: Decimal, batch: string | null = null) {
  const s = summary(user, bankrollId);
  run("INSERT INTO balance_checks (user_id, bankroll_id, at, amount, profit, batch) VALUES (?,?,?,?,?,?)", user.id, bankrollId, Date.now(), toMinor(inAccounts) + s.open, s.profit, batch);
}

/**
 * Takes over what the user sees at each bookmaker, without open stakes. Null means it isn't known.
 * The bankroll follows: its balance becomes the sum of them, and what that changes shows as untracked.
 */
export function setAccounts(user: User, bankrollId: number, seen: { bookmakerId: number; inAccount: number | null }[]) {
  transaction(() => {
    const known = new Map(accountsOf(bankrollId).map((a) => [a.id, a])), now = Date.now();
    for (const { bookmakerId, inAccount } of seen) {
      const a = known.get(bookmakerId);
      if (!a) throw new UserError("That bookmaker no longer exists.", 404);
      if (inAccount === null) run("DELETE FROM accounts WHERE bankroll_id = ? AND bookmaker_id = ?", bankrollId, bookmakerId);
      else if (inAccount !== a.available) run("INSERT OR REPLACE INTO accounts (bankroll_id, bookmaker_id, at, amount, profit) VALUES (?,?,?,?,?)", bankrollId, bookmakerId, now, inAccount + a.open, a.profit);
    }
    const set = accountsOf(bankrollId).filter((a) => a.balance !== null), total = set.reduce((s, a) => s + a.balance!, 0), s = summary(user, bankrollId);
    if (set.length && total !== s.balance) run("INSERT INTO balance_checks (user_id, bankroll_id, at, amount, profit) VALUES (?,?,?,?,?)", user.id, bankrollId, now, total, s.profit);
  });
}

export interface CashOptions {
  bankrollId: number; payees: Record<string, PayeeChoice>;
  /** Older entries that the file has one by one. They stay in the list but no longer count. Null picks all that name no bookmaker. */
  replace: number[] | null;
  /** What is in the accounts now. Null leaves the balance to the entries. */
  inAccounts: Decimal | null;
}
export interface PayeeRow { payee: string; choice: PayeeChoice; n: number; out: number; in: number }
export interface StandIn { id: number; kind: string; amount: number; at: number; note: string | null; replaced: boolean }

function parse(user: User, text: string) {
  const r = readCash(parseCsv(text), user.settings.timezone);
  if (r.missing.length) throw new UserError(`The first row must name the columns. Not found: ${r.missing.join(", ")}.`);
  if (!r.rows.length) throw new UserError("There are no transactions in this file.");
  return r;
}

function save(user: User, rows: CashRow[], o: CashOptions, batch: string) {
  const books = all<{ id: number; name: string }>("SELECT id, name FROM bookmakers WHERE user_id = ? ORDER BY id", user.id), day = (ms: number) => localParts(ms, user.settings.timezone).date;
  const payees = new Map<string, PayeeRow>();
  for (const r of rows) {
    const p = payees.get(r.payee) ?? { payee: r.payee, choice: o.payees[r.payee] ?? guessPayee(r.payee, books), n: 0, out: 0, in: 0 };
    p.n++; if (r.amount < 0) p.out -= r.amount; else p.in += r.amount;
    payees.set(r.payee, p);
  }
  const target = new Map([...payees.values()].map((p): [string, { book: number | null; label: string | null } | null] => {
    const [kind, value] = p.choice.split(":");
    if (kind === "cost" && value in COSTS) return [p.payee, { book: null, label: value }];
    if (kind === "new") return [p.payee, { book: bookmakerId(user.id, p.payee), label: null }];
    if (kind === "book" && books.some((b) => String(b.id) === value)) return [p.payee, { book: Number(value), label: null }];
    if (p.choice === "skip") return [p.payee, null];
    throw new UserError(`Choose what ${p.payee} is.`);
  }));
  // The same day, place and amount is the same transaction. Counted, because two equal deposits on one day are common and both real.
  const known = new Map<string, number>(), key = (at: number, book: number | null, label: string | null, amount: number) => `${day(at)}|${book}|${label}|${amount}`;
  for (const t of all<{ at: number; bookmaker_id: number | null; label: string | null; amount: number }>("SELECT at, bookmaker_id, label, amount FROM transactions WHERE bankroll_id = ? AND replaced_by IS NULL AND kind IN ('deposit', 'withdrawal', 'cost') AND (bookmaker_id IS NOT NULL OR kind = 'cost')", o.bankrollId))
    { const k = key(t.at, t.bookmaker_id, t.label, t.amount); known.set(k, (known.get(k) ?? 0) + 1); }
  const inFile = new Map<string, number>();
  let added = 0, duplicates = 0, skipped = 0, repeated = 0;
  const standIns = all<Omit<StandIn, "replaced">>("SELECT id, kind, amount, at, note FROM transactions WHERE bankroll_id = ? AND bookmaker_id IS NULL AND replaced_by IS NULL AND kind IN ('deposit', 'withdrawal', 'adjustment') ORDER BY at", o.bankrollId);
  for (const r of rows) {
    const t = target.get(r.payee);
    if (!t) { skipped++; continue; }
    const amount = t.label ? r.amount : -r.amount, k = key(r.at, t.book, t.label, amount), left = known.get(k) ?? 0;
    if (left) { known.set(k, left - 1); duplicates++; continue; }
    const before = inFile.get(k) ?? 0;
    inFile.set(k, before + 1); if (before) repeated++;
    run("INSERT INTO transactions (user_id, bankroll_id, bookmaker_id, kind, amount, at, note, label, outside, batch) VALUES (?,?,?,?,?,?,?,?,?,?)",
      user.id, o.bankrollId, t.book, t.label ? "cost" : amount > 0 ? "deposit" : "withdrawal", amount, r.at, r.note?.slice(0, 500) ?? null, t.label, +!!t.label, batch);
    added++;
  }
  const replaced = new Set(added ? (o.replace ?? standIns.map((s) => s.id)) : []);
  for (const s of standIns) if (replaced.has(s.id)) run("UPDATE transactions SET replaced_by = ? WHERE id = ?", batch, s.id);
  if (o.inAccounts && added) checkBalance(user, o.bankrollId, o.inAccounts, batch);
  return { payees: [...payees.values()].sort((a, b) => +(a.choice === "skip") - +(b.choice === "skip") || b.out + b.in - a.out - a.in), added, duplicates, skipped, repeated, standIns: standIns.map((s): StandIn => ({ ...s, replaced: replaced.has(s.id) })) };
}

class DryRun extends Error {}
/** The summary comes from really saving the file and taking it back, so it can't differ from what saving does. */
export function importCash(user: User, text: string, o: CashOptions, commit: boolean) {
  const { rows, errors } = parse(user, text), before = summary(user, o.bankrollId), batch = String(Date.now());
  const firstTime = !get("SELECT 1 FROM balance_checks WHERE bankroll_id = ?", o.bankrollId);
  let result: ReturnType<typeof save> & { after: ReturnType<typeof bankrollSummary> };
  try {
    transaction(() => { result = { ...save(user, rows, o, batch), after: summary(user, o.bankrollId) }; if (!commit) throw new DryRun(); });
  } catch (e) { if (!(e instanceof DryRun)) throw e; }
  const days = rows.map((r) => r.at);
  return { ...result!, before, firstTime, total: rows.length, from: Math.min(...days), to: Math.max(...days), errors: errors.slice(0, 200), errorCount: errors.length };
}
export type CashResult = ReturnType<typeof importCash>;

/** Takes one import back: its entries and its balance check go, and what it stood in for counts again. */
export function undoCash(user: User, batch: string) {
  return transaction(() => {
    const n = Number(run("DELETE FROM transactions WHERE user_id = ? AND batch = ?", user.id, batch).changes);
    if (!n) throw new UserError("That import no longer exists.", 404);
    run("DELETE FROM balance_checks WHERE user_id = ? AND batch = ?", user.id, batch);
    run("UPDATE transactions SET replaced_by = NULL WHERE user_id = ? AND replaced_by = ?", user.id, batch);
    return { removed: n };
  });
}
