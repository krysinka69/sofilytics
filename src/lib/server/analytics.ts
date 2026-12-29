import "server-only";
import { all, get, marks, type Params } from "./db";
import { buildWhere } from "./bets";
import { previousBounds, rangeBounds, type Bounds } from "./ranges";
import type { User } from "./auth";
import { token, type Filter } from "../filters";
import { EUROPE } from "../leagues";
import { Decimal, roundMinor } from "../engine/money";
import { bucketLabel, computeMetrics, DEFAULT_ODDS_BUCKETS, inBucket, outcome, runningBalance, type LedgerEntry, type MetricBet, type Metrics, type OddsBucket } from "../engine/metrics";
import type { Status } from "../engine/settle";
import { localParts, zonedToMs, type LocalParts } from "../engine/time";

export interface ABet extends MetricBet {
  id: number; bookmaker: string; sport: string; competition: string; country: string; type: string; side: string; market: string;
  live: boolean; tipster: string; category: string; bankrollId: number; local: LocalParts;
  /** False for a bet from a file that has dates only. */
  timed: boolean;
}

/** Converts minor units of a currency to the reporting currency at the user's stored rate; null when there is none. */
export function converter(user: User): (amount: number, currency: string) => number | null {
  const { currency: base, fxRates } = user.settings;
  const rate = (c: string) => (c === "CZK" ? new Decimal(1) : fxRates[c] && Number(fxRates[c]) > 0 ? new Decimal(fxRates[c]) : null);
  const factors = new Map<string, Decimal | null>();
  return (amount, currency) => {
    if (currency === base) return amount;
    if (!factors.has(currency)) { const a = rate(currency), b = rate(base); factors.set(currency, a && b ? a.div(b) : null); }
    const f = factors.get(currency);
    return f ? roundMinor(f.times(amount)) : null;
  };
}

interface Raw { id: number; placed_at: number; status: Status; freebet: number; odds: number; stake: number; risk: number; payout: number | null; profit: number | null;
  potential_payout: number; clv: number | null; ev: number | null; bookmaker: string | null; sport: string | null; competition: string | null; country: string | null;
  type: string; side: string; market: string | null; live: number; tipster: string | null; category: string | null; bankroll_id: number; currency: string; source: string }

export function loadBets(user: User, f: Filter, bounds?: Bounds): { bets: ABet[]; unconverted: string[] } {
  const w = buildWhere(user, f, { ignoreDates: !!bounds });
  const params: Params = [...w.params];
  let sql = w.sql;
  if (bounds?.from != null) { sql += " AND b.placed_at >= ?"; params.push(bounds.from); }
  if (bounds?.to != null) { sql += " AND b.placed_at < ?"; params.push(bounds.to); }
  const rows = all<Raw>(`SELECT b.id, b.placed_at, b.status, b.freebet, b.odds, b.stake, b.risk, b.payout, b.profit, b.potential_payout, b.clv, b.ev, bm.name AS bookmaker,
    b.sport, b.competition, b.country, b.type, b.side, b.market, b.live, b.tipster, b.category, b.bankroll_id, b.source, br.currency
    FROM bets b JOIN bankrolls br ON br.id = b.bankroll_id LEFT JOIN bookmakers bm ON bm.id = b.bookmaker_id WHERE ${sql} ORDER BY b.placed_at, b.id`, ...params);
  const convert = converter(user), missing = new Set<string>(), bets: ABet[] = [];
  for (const r of rows) {
    const c = (v: number) => convert(v, r.currency);
    const stake = c(r.stake);
    if (stake === null) { missing.add(r.currency); continue; }
    const local = localParts(r.placed_at, user.settings.timezone), [y, m, d] = local.date.split("-").map(Number);
    const risk = c(r.risk)!, payout = r.payout === null ? null : c(r.payout)!;
    bets.push({
      id: r.id, placedAt: r.placed_at, status: r.status, freebet: !!r.freebet, odds: r.odds, stake, risk, payout, profit: payout === null ? null : payout - risk,
      potentialPayout: c(r.potential_payout)!, clv: r.clv, ev: r.ev, bookmaker: r.bookmaker ?? "", sport: r.sport ?? "", competition: r.competition ?? "",
      country: r.country ?? "", type: r.type, side: r.side, market: r.market ?? "", live: !!r.live, tipster: r.tipster ?? "", category: r.category ?? "",
      bankrollId: r.bankroll_id, local, timed: r.source !== "csv" || r.placed_at !== zonedToMs(y, m, d, 0, 0, user.settings.timezone),
    });
  }
  return { bets, unconverted: [...missing] };
}

export function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of items) { const k = key(i); const g = m.get(k); if (g) g.push(i); else m.set(k, [i]); }
  return m;
}

export interface DayPoint { date: string; profit: number; cumulative: number; turnover: number; yield: number | null; bets: number }
export function dailySeries(bets: ABet[], step: "date" | "week" | "month" = "date"): DayPoint[] {
  let cumulative = 0, turnover = 0;
  const out: DayPoint[] = [];
  for (const [date, group] of groupBy(bets.filter((b) => b.profit !== null), (b) => b.local[step])) {
    const profit = group.reduce((s, b) => s + b.profit!, 0);
    const staked = group.reduce((s, b) => s + b.risk, 0);
    cumulative += profit; turnover += staked;
    out.push({ date, profit, cumulative, turnover: staked, yield: turnover ? (cumulative / turnover) * 100 : null, bets: group.length });
  }
  return out;
}

export const LABELS: Record<string, string> = { single: "Single", accumulator: "Accumulator", system: "System", back: "Back", lay: "Lay" };
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const STAKE_EDGES = [0, 50, 100, 200, 300, 500, 1000, 2000, 5000];
export const DIMENSIONS = ["bookmaker", "sport", "competition", "country", "type", "side", "market", "odds", "stake", "weekday", "hour", "month", "live", "tipster", "category", "tag"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export interface BreakdownRow { key: string; label: string; metrics: Metrics; series?: { date: string; cumulative: number }[] }

export function toBuckets(edges: number[] | undefined, fallback: OddsBucket[]): OddsBucket[] {
  const e = [...new Set(edges ?? [])].filter((x) => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  return e.length ? e.map((from, i) => ({ from, to: e[i + 1] ?? null })) : fallback;
}

export function breakdown(user: User, bets: ABet[], dim: Dimension, o: { edges?: number[]; series?: boolean } = {}): BreakdownRow[] {
  let groups: [string, string, ABet[]][] = [];
  const by = (key: (b: ABet) => string, label = (k: string) => k || "Not set") => [...groupBy(bets, key)].map(([k, g]) => [k, label(k), g] as [string, string, ABet[]]);
  if (dim === "odds") {
    groups = toBuckets(o.edges, DEFAULT_ODDS_BUCKETS).map((b) => [String(b.from), bucketLabel(b), bets.filter((x) => inBucket(x.odds, b))]);
  } else if (dim === "stake") {
    groups = toBuckets(o.edges, toBuckets(STAKE_EDGES, [])).map((b) => [String(b.from), b.to === null ? `${b.from}+` : `${b.from}–${(b.to - 0.01).toFixed(2)}`,
      bets.filter((x) => x.stake >= b.from * 100 && (b.to === null || x.stake < b.to * 100))]);
  } else if (dim === "weekday") {
    const g = groupBy(bets, (b) => String(b.local.weekday)); groups = WEEKDAYS.map((l, i) => [String(i), l, g.get(String(i)) ?? []]);
  } else if (dim === "hour") {
    const g = groupBy(bets.filter((b) => b.timed), (b) => String(b.local.hour)); groups = Array.from({ length: 24 }, (_, h) => [String(h), `${String(h).padStart(2, "0")}:00`, g.get(String(h)) ?? []]);
  } else if (dim === "tag") {
    const m = new Map<string, Set<number>>();
    for (const t of all<{ bet_id: number; name: string }>("SELECT bt.bet_id, t.name FROM bet_tags bt JOIN tags t ON t.id = bt.tag_id WHERE t.user_id = ?", user.id))
      m.set(t.name, (m.get(t.name) ?? new Set()).add(t.bet_id));
    groups = [...m].map(([name, ids]) => [name, name, bets.filter((b) => ids.has(b.id))]);
  } else if (dim === "live") groups = by((b) => (b.live ? "1" : "0"), (k) => (k === "1" ? "Live" : "Prematch"));
  else if (dim === "month") groups = by((b) => b.local.month);
  else groups = by((b) => b[dim], (k) => LABELS[k] ?? (k || (dim === "bookmaker" ? "No bookmaker" : "Not set")));

  const ordered = ["odds", "stake", "weekday", "hour", "month"].includes(dim);
  const rows = groups.filter(([, , g]) => g.length || ["odds", "weekday"].includes(dim)).map(([key, label, g]) => ({ key, label, metrics: computeMetrics(g), g }));
  if (!ordered) rows.sort((a, b) => b.metrics.netProfit - a.metrics.netProfit);
  return rows.map(({ g, ...r }, i) => (o.series && i < 40 ? { ...r, series: thin(dailySeries(g)) } : r));
}
function thin(points: DayPoint[], max = 80) {
  const every = Math.max(1, Math.ceil(points.length / max));
  return points.filter((_, i) => i % every === 0 || i === points.length - 1).map((p) => ({ date: p.date, cumulative: p.cumulative }));
}

/* ---------- bankroll balances ---------- */
export interface BankrollRow { id: number; name: string; currency: string; initial_balance: number; opened_at: number; archived: number; is_demo: number }
export const bankrollsOf = (userId: number) => all<BankrollRow>("SELECT id, name, currency, initial_balance, opened_at, archived, is_demo FROM bankrolls WHERE user_id = ? ORDER BY archived, is_demo, name", userId);

/** What moves the balance: not an entry that an import has taken the place of, and not a cost paid from elsewhere. */
const COUNTED = "replaced_by IS NULL AND outside = 0";

/**
 * A check says what was really in the accounts. What the entries up to then don't explain, such as casino play or bets that were never logged,
 * becomes a step of its own on that day. It is worked out each time, so an older deposit added later makes it smaller and leaves the balance alone.
 */
function untrackedSteps(b: BankrollRow): { at: number; amount: number }[] {
  let before = 0;
  return all<{ at: number; amount: number; profit: number }>("SELECT at, amount, profit FROM balance_checks WHERE bankroll_id = ? ORDER BY at, id", b.id).map((c) => {
    const { net } = get<{ net: number }>(`SELECT ifnull(sum(amount), 0) AS net FROM transactions WHERE bankroll_id = ? AND at <= ? AND ${COUNTED}`, b.id, c.at)!;
    const gap = c.amount - b.initial_balance - net - c.profit, step = gap - before;
    before = gap;
    return { at: c.at, amount: step };
  });
}

/**
 * Deposits and transfers move the balance; only bets move profit. Amounts in the bankroll's own currency.
 * The balance is always: started with + deposits + profit - withdrawals + moved or corrected - costs from an account + untracked. `mismatch` is what breaks that.
 */
export function bankrollSummary(b: BankrollRow) {
  const s = get<{ bets: number; settled: number; pending: number; profit: number; turnover: number; open: number }>(
    `SELECT count(*) AS bets, count(profit) AS settled, count(*) - count(profit) AS pending, ifnull(sum(profit), 0) AS profit,
     ifnull(sum(CASE WHEN profit IS NOT NULL THEN risk END), 0) AS turnover, ifnull(sum(CASE WHEN profit IS NULL THEN risk END), 0) AS open FROM bets WHERE bankroll_id = ?`, b.id)!;
  const t = get<{ deposits: number; withdrawals: number; adjustments: number; transfers: number; costs: number; net: number }>(
    `SELECT ifnull(sum(CASE WHEN kind = 'deposit' THEN amount END), 0) AS deposits, ifnull(-sum(CASE WHEN kind = 'withdrawal' THEN amount END), 0) AS withdrawals,
     ifnull(sum(CASE WHEN kind = 'adjustment' THEN amount END), 0) AS adjustments, ifnull(sum(CASE WHEN kind = 'transfer' THEN amount END), 0) AS transfers,
     ifnull(-sum(CASE WHEN kind = 'cost' THEN amount END), 0) AS costs, ifnull(sum(amount), 0) AS net FROM transactions WHERE bankroll_id = ? AND ${COUNTED}`, b.id)!;
  const { spent } = get<{ spent: number }>("SELECT ifnull(-sum(amount), 0) AS spent FROM transactions WHERE bankroll_id = ? AND kind = 'cost' AND replaced_by IS NULL", b.id)!;
  const untracked = untrackedSteps(b).reduce((sum, u) => sum + u.amount, 0), balance = b.initial_balance + t.net + s.profit + untracked;
  const mismatch = balance - (b.initial_balance + t.deposits + s.profit - t.withdrawals + t.transfers + t.adjustments - t.costs + untracked);
  const capital = b.initial_balance + t.deposits;
  return { ...b, ...s, ...t, spent, untracked, mismatch, balance, available: balance - s.open, yield: s.turnover ? (s.profit / s.turnover) * 100 : null, returnOnCapital: capital > 0 ? (s.profit / capital) * 100 : null };
}

/**
 * What is at each bookmaker used in a bankroll, in its currency: the amount last entered, moved on by the bets settled and the money recorded since.
 * Without such an amount it can only be known if the deposits are recorded and no bet is missing its bookmaker; otherwise it is null.
 */
export function accountsOf(bankrollId: number) {
  const unnamed = !!get("SELECT 1 FROM bets WHERE bankroll_id = ? AND bookmaker_id IS NULL AND profit IS NOT NULL LIMIT 1", bankrollId);
  return all<{ id: number; name: string; at: number | null; amount: number | null; before: number | null; bets: number; profit: number; open: number; entries: number; moved: number }>(
    `SELECT m.id, m.name, a.at, a.amount, a.profit AS before, count(b.id) AS bets, ifnull(sum(b.profit), 0) AS profit, ifnull(sum(CASE WHEN b.profit IS NULL THEN b.risk END), 0) AS open,
     (SELECT count(*) FROM transactions t WHERE t.bankroll_id = ?1 AND t.bookmaker_id = m.id AND ${COUNTED}) AS entries,
     (SELECT ifnull(sum(t.amount), 0) FROM transactions t WHERE t.bankroll_id = ?1 AND t.bookmaker_id = m.id AND ${COUNTED} AND t.at > ifnull(a.at, -1)) AS moved
     FROM bookmakers m LEFT JOIN accounts a ON a.bookmaker_id = m.id AND a.bankroll_id = ?1 LEFT JOIN bets b ON b.bookmaker_id = m.id AND b.bankroll_id = ?1
     WHERE m.user_id = (SELECT user_id FROM bankrolls WHERE id = ?1) GROUP BY m.id ORDER BY m.name`, bankrollId).map(({ amount, before, entries, moved, ...m }) => {
    const balance = amount !== null ? amount + m.profit - before! + moved : entries && !unnamed ? m.profit + moved : null;
    return { ...m, balance, available: balance === null ? null : balance - m.open };
  });
}
/** The same over several bankrolls, in the reporting currency, without the bookmakers never used there. Most money first, unknown amounts last. */
export function accountTotals(user: User, bankrolls: BankrollRow[]) {
  const convert = converter(user), books = new Map<number, { id: number; name: string; bets: number; open: number; balance: number | null; available: number | null }>();
  for (const b of bankrolls) for (const a of accountsOf(b.id)) {
    if (!a.bets && a.balance === null) continue;
    const m = books.get(a.id) ?? { id: a.id, name: a.name, bets: 0, open: 0, balance: null, available: null };
    m.bets += a.bets; m.open += convert(a.open, b.currency) ?? 0;
    if (a.balance !== null) { m.balance = (m.balance ?? 0) + (convert(a.balance, b.currency) ?? 0); m.available = (m.available ?? 0) + (convert(a.available!, b.currency) ?? 0); }
    books.set(a.id, m);
  }
  return [...books.values()].sort((a, b) => +(a.balance === null) - +(b.balance === null) || (b.balance ?? 0) - (a.balance ?? 0) || b.bets - a.bets);
}

/** Money put in and taken out at each bookmaker, in the reporting currency. The last row holds entries without one. */
export function cashByBook(user: User, bankrollIds: number[]) {
  const convert = converter(user), books = new Map<string, { name: string | null; deposits: number; withdrawals: number }>();
  for (const r of all<{ name: string | null; currency: string; deposits: number; withdrawals: number }>(`SELECT m.name, r.currency, ifnull(sum(CASE WHEN t.kind = 'deposit' THEN t.amount END), 0) AS deposits,
    ifnull(-sum(CASE WHEN t.kind = 'withdrawal' THEN t.amount END), 0) AS withdrawals FROM transactions t JOIN bankrolls r ON r.id = t.bankroll_id LEFT JOIN bookmakers m ON m.id = t.bookmaker_id
    WHERE t.bankroll_id IN (${marks(bankrollIds.length)}) AND t.kind IN ('deposit', 'withdrawal') AND ${COUNTED} GROUP BY t.bookmaker_id, r.currency`, ...bankrollIds)) {
    const b = books.get(r.name ?? "") ?? { name: r.name, deposits: 0, withdrawals: 0 };
    b.deposits += convert(r.deposits, r.currency) ?? 0; b.withdrawals += convert(r.withdrawals, r.currency) ?? 0;
    books.set(r.name ?? "", b);
  }
  return [...books.values()].map((b) => ({ ...b, net: b.withdrawals - b.deposits })).sort((a, b) => +!a.name - +!b.name || b.net - a.net);
}
/** What was spent beside the bets, by what it was for. */
export function costsByLabel(user: User, bankrollIds: number[]) {
  const convert = converter(user), labels = new Map<string, number>();
  for (const r of all<{ label: string | null; currency: string; spent: number }>(`SELECT t.label, r.currency, -sum(t.amount) AS spent FROM transactions t JOIN bankrolls r ON r.id = t.bankroll_id
    WHERE t.bankroll_id IN (${marks(bankrollIds.length)}) AND t.kind = 'cost' AND t.replaced_by IS NULL GROUP BY t.label, r.currency`, ...bankrollIds)) labels.set(r.label ?? "other", (labels.get(r.label ?? "other") ?? 0) + (convert(r.spent, r.currency) ?? 0));
  return [...labels].map(([label, spent]) => ({ label, spent })).sort((a, b) => b.spent - a.spent);
}

/** Combined end-of-day balance. Money in and out counts here, but is never part of profit. */
export function balanceSeries(user: User, bankrollIds: number[] | undefined, bounds?: Bounds) {
  const convert = converter(user), rolls = bankrollsOf(user.id).filter((b) => (bankrollIds?.length ? bankrollIds.includes(b.id) : !b.archived));
  const entries: LedgerEntry[] = [], missing = new Set<string>();
  for (const b of rolls) {
    if (convert(1, b.currency) === null) { missing.add(b.currency); continue; }
    const bets = all<{ at: number; amount: number }>("SELECT placed_at AS at, profit AS amount FROM bets WHERE bankroll_id = ? AND profit IS NOT NULL", b.id);
    const tx = [...all<{ at: number; amount: number }>(`SELECT at, amount FROM transactions WHERE bankroll_id = ? AND ${COUNTED}`, b.id), ...untrackedSteps(b)];
    const first = [...bets, ...tx].reduce((m, e) => Math.min(m, e.at), b.opened_at);
    entries.push({ at: first, amount: convert(b.initial_balance, b.currency)! });
    for (const e of [...bets, ...tx]) entries.push({ at: e.at, amount: convert(e.amount, b.currency)! });
  }
  const running = runningBalance(0, entries);
  const days = new Map<string, number>();
  let opening = 0;
  for (const p of running) {
    if (bounds?.from != null && p.at < bounds.from) { opening = p.balance; continue; }
    if (bounds?.to != null && p.at >= bounds.to) break;
    days.set(localParts(p.at, user.settings.timezone).date, p.balance);
  }
  const series = [...days].map(([date, balance]) => ({ date, balance }));
  if (bounds?.fromDate && series[0]?.date !== bounds.fromDate && opening !== 0) series.unshift({ date: bounds.fromDate, balance: opening });
  return { series, current: running.at(-1)?.balance ?? 0, unconverted: [...missing] };
}

/* ---------- what works ---------- */
export interface Choice { key: string; label: string; note: string; bets: number; profit: number; turnover: number; yield: number | null; filter: Partial<Filter> }
const inSport = (sport: string) => (sport ? ` in ${/^(American|Aussie|Formula|[A-Z]{2})/.test(sport) ? sport : sport.toLowerCase()}` : "");
const choice = (key: string, label: string, note: string, filter: Partial<Filter>, group: ABet[]): Choice => {
  const profit = group.reduce((s, b) => s + b.profit!, 0), turnover = group.reduce((s, b) => s + b.risk, 0);
  return { key, label, note, filter, bets: group.length, profit, turnover, yield: turnover ? (profit / turnover) * 100 : null };
};
/** Each market within its sport, because a handicap in basketball has little to do with one in handball. */
const marketChoices = (settled: ABet[]) => [...groupBy(settled.filter((b) => b.type === "single" && b.market), (b) => token(b.sport, b.market))]
  .map(([key, g]) => choice(`market ${key}`, g[0].market, g[0].sport, { type: ["single"], market: [key] }, g));
const leagueChoices = (settled: ABet[]) => [...groupBy(settled.filter((b) => b.type === "single" && b.competition && !b.competition.endsWith(", other")), (b) => token(b.sport, b.competition))]
  .map(([key, g]) => choice(`league ${key}`, g[0].competition, g[0].sport !== "Football" ? g[0].sport : g[0].country === EUROPE || g[0].country === "International" ? "" : g[0].country, { type: ["single"], competition: [key] }, g));
const ticketChoices = (settled: ABet[]) => [...groupBy(settled.filter((b) => b.type !== "single"), (b) => b.type)]
  .map(([type, g]) => choice(`type ${type}`, `${LABELS[type]}s`, "", { type: [type as "accumulator" | "system"] }, g));

/** The markets, and apart from them the leagues, that made and lost the most. Those with only a few settled bets are left out. */
export function whatWorks(bets: ABet[], limit = 5) {
  const settled = bets.filter((b) => b.profit !== null), atLeast = Math.max(10, Math.ceil(settled.length / 100));
  const ends = (all: Choice[]) => {
    const enough = all.filter((c) => c.bets >= atLeast);
    return { best: enough.filter((c) => c.profit > 0).sort((a, b) => b.profit - a.profit).slice(0, limit), worst: enough.filter((c) => c.profit < 0).sort((a, b) => a.profit - b.profit).slice(0, limit) };
  };
  return { atLeast, market: ends(marketChoices(settled).filter((c) => c.label !== "Other")), league: ends(leagueChoices(settled)) };
}

/* ---------- the overview ---------- */
export function overview(user: User, f: Filter) {
  const tz = user.settings.timezone, bounds = rangeBounds(f, tz), prevBounds = previousBounds(bounds, tz);
  const { bets, unconverted } = loadBets(user, f, bounds);
  const metrics = computeMetrics(bets);
  const prev = prevBounds ? computeMetrics(loadBets(user, f, prevBounds).bets) : null;
  const balance = balanceSeries(user, f.bankroll, bounds);
  const pick = (dim: Dimension) => breakdown(user, bets, dim).map((r) => ({ key: r.key, label: r.label, bets: r.metrics.settled, profit: r.metrics.netProfit, turnover: r.metrics.turnover, yield: r.metrics.yield }));
  const settled = bets.filter((b) => b.profit !== null);
  const by = { bookmaker: pick("bookmaker"), sport: pick("sport"), type: pick("type"), market: [...marketChoices(settled), ...ticketChoices(settled)].sort((a, b) => b.profit - a.profit).map(({ key, label, note, bets: n, profit, turnover, yield: y }) => ({ key, label: label + inSport(note), bets: n, profit, turnover, yield: y })), odds: pick("odds") };
  const statuses = new Map<Status, number>();
  for (const b of bets) statuses.set(b.status, (statuses.get(b.status) ?? 0) + 1);
  return {
    metrics, previous: prev && prevBounds ? { metrics: prev, from: prevBounds.fromDate, to: prevBounds.toDate } : null,
    bounds: { from: bounds.fromDate, to: bounds.toDate }, currency: user.settings.currency, unconverted: [...new Set([...unconverted, ...balance.unconverted])],
    balance, day: dailySeries(bets), week: dailySeries(bets, "week"), month: dailySeries(bets, "month"), by,
    results: [...statuses].map(([status, n]) => ({ status, n })),
    stakes: breakdown(user, bets, "stake").map((r) => ({ label: r.label, n: r.metrics.bets })),
    works: whatWorks(bets),
    hasDemo: !!get("SELECT 1 FROM bankrolls WHERE user_id = ? AND is_demo = 1 LIMIT 1", user.id),
  };
}
export type Overview = ReturnType<typeof overview>;
export { outcome };
