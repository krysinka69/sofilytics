import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { all, get, marks, run, transaction, type Params } from "./db";
import { UserError, type User } from "./auth";
import { rangeBounds } from "./ranges";
import { parseDecimal, toMinor, toOddsInt } from "../engine/money";
import { BET_TYPES, combinedOdds, LEG_STATUSES, settle, STATUSES, type BetType, type LegStatus, type Side, type Status } from "../engine/settle";
import { readToken, type Filter } from "../filters";
import { countryOf, guessLeague, TOP } from "../leagues";
import type { ColumnKey } from "../settings";

/* ---------- the stored shape ---------- */
/** What the bookmaker itself wrote, kept so that a better reading of it stays possible. `known` is the name betano.py gave the market. */
export interface Original { market: string | null; selection: string | null; known?: string | null }
interface Source { original?: Original | null; /** The league follows from the two teams, not from the bookmaker or the user. */ leagueGuess?: boolean }
export interface LegDraft extends Source { sport: string | null; country?: string | null; competition: string | null; event: string; market: string | null; selection: string | null; odds: number; status: LegStatus }
export interface BetDraft extends Source {
  bankrollId: number; bookmakerId: number | null; placedAt: number; type: BetType; side: Side; status: Status;
  sport: string | null; country: string | null; competition: string | null; event: string; market: string | null; selection: string | null;
  odds: number; stake: number; freebet: boolean; live: boolean; commission: string | null; bonus: number | null; cashout: number | null;
  payoutOverride: number | null; systemSizes: number[] | null; closingOdds: number | null; probability: string | null;
  tipster: string | null; category: string | null; notes: string | null; tags: string[]; legs: LegDraft[];
  source?: string; externalId?: string | null; baxId?: string | null; isDemo?: boolean;
}

/* ---------- validation of what a form or script sends ---------- */
const text = (max = 200) => z.string().trim().max(max).nullish().transform((v) => v || null);
const decimal = (label: string, min: number, max: number) => z.union([z.string(), z.number()]).transform((v, ctx) => {
  const d = parseDecimal(v);
  if (!d || d.lt(min) || d.gt(max)) {
    ctx.addIssue({ code: "custom", message: !d ? `${label} must be a number` : `${label} must be between ${min} and ${max}` });
    return z.NEVER;
  }
  return d;
});
const optional = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === "" || v === undefined ? null : v), s.nullable());
const money = (label: string, min = 0) => decimal(label, min, 1e10).transform(toMinor);
const oddsField = (label: string) => decimal(label, 1, 100_000).transform(toOddsInt);

const legSchema = z.object({
  sport: text(80), competition: text(), event: z.string().trim().min(1, "Every selection needs an event").max(300),
  market: text(), selection: text(500), odds: oddsField("Selection odds"), status: z.enum(LEG_STATUSES).default("pending"),
});
export const betSchema = z.object({
  bankrollId: z.number().int(), bookmakerId: z.number().int().nullable(),
  placedAt: z.number().int().min(0).max(4_102_444_800_000),
  type: z.enum(BET_TYPES), side: z.enum(["back", "lay"]).default("back"), status: z.enum(STATUSES).default("pending"),
  sport: text(80), country: text(80), competition: text(), event: text(300), market: text(), selection: text(500),
  odds: optional(oddsField("Odds")), stake: money("Stake"),
  freebet: z.boolean().default(false), live: z.boolean().default(false),
  commission: optional(decimal("Commission", 0, 100).transform(String)), bonus: optional(money("Bonus")),
  cashout: optional(money("Cash-out")), payoutOverride: optional(money("Actual payout")),
  systemSizes: z.array(z.number().int().min(1).max(20)).max(20).nullish().transform((v) => (v?.length ? [...new Set(v)].sort((a, b) => a - b) : null)),
  closingOdds: optional(oddsField("Closing odds")), probability: optional(decimal("Probability", 0.0001, 100).transform(String)),
  tipster: text(80), category: text(80), notes: text(5000),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).default([]), legs: z.array(legSchema).max(30).default([]),
}).transform((b, ctx): BetDraft => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  let { odds, event, sport, country, competition } = b;
  let { legs } = b;
  if (b.type === "single") {
    legs = [];
    if (!odds) issue("odds", "Enter the odds");
    if (!event) issue("event", "Enter the event");
  } else {
    if (legs.length < 2) issue("legs", "Add at least two selections");
    if (b.side === "lay") issue("side", "Only single bets can be lay bets");
    if (b.type === "system") {
      if (!b.systemSizes) issue("systemSizes", "Choose the combination sizes, for example 2 of 3");
      else if (b.systemSizes.some((k) => k > legs.length)) issue("systemSizes", "A combination cannot be larger than the number of selections");
      odds = combinedOdds("system", legs, b.systemSizes);
    } else odds ??= combinedOdds("accumulator", legs);
    ({ event, sport, country, competition } = describeLegs(legs));
  }
  if (b.status === "cashed_out" && b.cashout === null) issue("cashout", "Enter the amount you cashed out for");
  if (b.side === "lay" && b.freebet) issue("freebet", "A lay bet cannot be a free bet");
  return { ...b, odds: odds ?? 10_000, event: event ?? "", sport, country, competition, legs, systemSizes: b.type === "system" ? b.systemSizes : null };
});

/** One parent row stands for the ticket. A ticket across sports is filed under "Mixed", so no bet is counted twice. */
export function describeLegs(legs: LegDraft[]) {
  const shared = (key: "sport" | "country" | "competition") => {
    const values = [...new Set(legs.map((l) => l[key] ?? ""))];
    return values.length === 1 ? values[0] || null : key === "sport" ? "Mixed" : null;
  };
  return { event: legs.map((l) => l.event).join(" + ").slice(0, 2000), sport: shared("sport"), country: shared("country"), competition: shared("competition") };
}

/* ---------- writing ---------- */
const COLUMNS = ["bankroll_id", "bookmaker_id", "placed_at", "type", "side", "status", "sport", "country", "competition", "event", "market", "selection",
  "odds", "stake", "freebet", "live", "commission", "bonus", "cashout", "payout_override", "system_sizes", "closing_odds", "probability", "tipster",
  "category", "notes", "risk", "potential_payout", "payout", "profit", "clv", "ev", "updated_at"];

function values(b: BetDraft): Params {
  const r = settle(b);
  return [b.bankrollId, b.bookmakerId, b.placedAt, b.type, b.side, r.status, b.sport, b.country, b.competition, b.event, b.market, b.selection,
    b.odds, b.stake, +b.freebet, +b.live, b.commission, b.bonus, b.cashout, b.payoutOverride, b.systemSizes ? JSON.stringify(b.systemSizes) : null,
    b.closingOdds, b.probability, b.tipster, b.category, b.notes, r.risk, r.potentialPayout, r.payout, r.profit, r.clv, r.ev, Date.now()];
}

export function assertOwned(userId: number, table: "bankrolls" | "bookmakers" | "bets", id: number) {
  if (!get(`SELECT 1 FROM ${table} WHERE id = ? AND user_id = ?`, id, userId)) throw new UserError(`That ${table.slice(0, -1)} no longer exists.`, 404);
}

interface Placed { country: string | null; competition: string | null; original: string | null; league_guess: number }
type OldLeg = Placed & { event: string; position: number };
/** Fills in what the sender left out: the league from the team names on a new bet, its country, and the bookmaker's wording on an old one. */
function place(b: Pick<BetDraft, "sport" | "event" | "competition" | "original" | "leagueGuess"> & { country?: string | null }, old: Placed | undefined, guess: boolean): Placed {
  const original = b.original ? JSON.stringify(b.original) : old?.original ?? null, competition = b.competition;
  if (old && competition === old.competition) { const country = b.country === undefined ? old.country : b.country; return { country, competition, original, league_guess: country === old.country ? old.league_guess : 0 }; }
  if (!competition && guess) { const g = guessLeague(b.sport, b.event); return { country: b.country || g.country, competition: g.competition, original, league_guess: +!!g.competition }; }
  // A new league brings its own country, unless the country was changed along with it.
  const country = b.country && b.country !== old?.country ? b.country : countryOf(b.sport, competition) ?? b.country ?? null;
  return { country, competition, original, league_guess: +(!old && !!b.leagueGuess) };
}

export function saveBet(userId: number, draft: BetDraft, id?: number): number {
  return transaction(() => {
    const old = id === undefined ? undefined : get<Placed>("SELECT country, competition, original, league_guess FROM bets WHERE id = ? AND user_id = ?", id, userId);
    const oldLegs = id === undefined ? [] : all<OldLeg>("SELECT event, position, country, competition, original, league_guess FROM bet_legs WHERE bet_id = ? ORDER BY position", id), guess = id === undefined && !draft.isDemo;
    const legPlaces = draft.legs.map((l, i) => place({ ...l, country: l.country ?? undefined }, oldLegs.find((o) => o.position === i && o.event === l.event), guess));
    const legs = draft.legs.map((l, i) => ({ ...l, country: legPlaces[i].country, competition: legPlaces[i].competition }));
    // An accumulator's league follows from its selections.
    const mine: Placed = legs.length ? { country: describeLegs(legs).country ?? draft.country, competition: describeLegs(legs).competition, original: null, league_guess: 0 } : place(draft, old, guess);
    const b: BetDraft = { ...draft, legs, country: mine.country, competition: mine.competition };
    assertOwned(userId, "bankrolls", b.bankrollId);
    if (b.bookmakerId !== null) assertOwned(userId, "bookmakers", b.bookmakerId);
    let betId: number;
    if (id === undefined) {
      const cols = [...COLUMNS, "user_id", "source", "external_id", "bax_id", "is_demo", "created_at"];
      betId = Number(run(`INSERT INTO bets (${cols.join(",")}) VALUES (${marks(cols.length)})`,
        ...values(b), userId, b.source ?? "manual", b.externalId ?? null, b.baxId ?? null, +!!b.isDemo, Date.now()).lastInsertRowid);
    } else {
      assertOwned(userId, "bets", id);
      if (b.externalId !== undefined) run("UPDATE bets SET external_id = ? WHERE id = ?", b.externalId, id);
      if (b.baxId !== undefined) run("UPDATE bets SET bax_id = ? WHERE id = ?", b.baxId, id);
      run(`UPDATE bets SET ${COLUMNS.map((c) => c + " = ?").join(",")} WHERE id = ? AND user_id = ?`, ...values(b), id, userId);
      run("DELETE FROM bet_legs WHERE bet_id = ?", id);
      run("DELETE FROM bet_tags WHERE bet_id = ?", id);
      betId = id;
    }
    run("UPDATE bets SET original = ?, league_guess = ? WHERE id = ?", mine.original, mine.league_guess, betId);
    b.legs.forEach((l, i) => run("INSERT INTO bet_legs (bet_id, position, sport, country, competition, event, market, selection, odds, status, original, league_guess) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      betId, i, l.sport, l.country ?? null, l.competition, l.event, l.market, l.selection, l.odds, l.status, legPlaces[i].original, legPlaces[i].league_guess));
    for (const name of new Set(b.tags)) run("INSERT OR IGNORE INTO bet_tags VALUES (?, ?)", betId, tagId(userId, name));
    return betId;
  });
}

function tagId(userId: number, name: string): number {
  run("INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)", userId, name);
  return get<{ id: number }>("SELECT id FROM tags WHERE user_id = ? AND name = ?", userId, name)!.id;
}
export function bookmakerId(userId: number, name: string | null | undefined): number | null {
  const clean = name?.trim().slice(0, 80);
  if (!clean) return null;
  run("INSERT OR IGNORE INTO bookmakers (user_id, name) VALUES (?, ?)", userId, clean);
  return get<{ id: number }>("SELECT id FROM bookmakers WHERE user_id = ? AND name = ?", userId, clean)!.id;
}

/* ---------- reading ---------- */
interface Row {
  id: number; bankroll_id: number; bookmaker_id: number | null; placed_at: number; type: BetType; side: Side; status: Status;
  sport: string | null; country: string | null; competition: string | null; event: string; market: string | null; selection: string | null;
  odds: number; stake: number; freebet: number; live: number; commission: string | null; bonus: number | null; cashout: number | null;
  payout_override: number | null; system_sizes: string | null; closing_odds: number | null; probability: string | null; tipster: string | null;
  category: string | null; notes: string | null; risk: number; potential_payout: number; payout: number | null; profit: number | null;
  clv: number | null; ev: number | null; source: string; external_id: string | null; bax_id: string | null; is_demo: number;
  bookmaker: string | null; bankroll: string; currency: string; original: string | null; league_guess: number;
}
export type BetView = Omit<BetDraft, "isDemo" | "source"> & {
  id: number; risk: number; potentialPayout: number; payout: number | null; profit: number | null; clv: number | null; ev: number | null;
  bookmaker: string | null; bankroll: string; currency: string; source: string; isDemo: boolean;
};
const SELECT = `SELECT b.*, bm.name AS bookmaker, br.name AS bankroll, br.currency FROM bets b
  JOIN bankrolls br ON br.id = b.bankroll_id LEFT JOIN bookmakers bm ON bm.id = b.bookmaker_id`;

function hydrate(rows: Row[]): BetView[] {
  const legs = new Map<number, LegDraft[]>(), tags = new Map<number, string[]>();
  for (let i = 0; i < rows.length; i += 500) {
    const ids = rows.slice(i, i + 500).map((r) => r.id);
    for (const l of all<Omit<LegDraft, "original" | "leagueGuess"> & { bet_id: number; original: string | null; league_guess: number }>(`SELECT bet_id, sport, country, competition, event, market, selection, odds, status, original, league_guess FROM bet_legs WHERE bet_id IN (${marks(ids.length)}) ORDER BY bet_id, position`, ...ids)) {
      const { bet_id, original, league_guess, ...leg } = l;
      legs.set(bet_id, [...(legs.get(bet_id) ?? []), { ...leg, original: original ? JSON.parse(original) : null, leagueGuess: !!league_guess }]);
    }
    for (const t of all<{ bet_id: number; name: string }>(`SELECT bt.bet_id, t.name FROM bet_tags bt JOIN tags t ON t.id = bt.tag_id WHERE bt.bet_id IN (${marks(ids.length)}) ORDER BY t.name`, ...ids))
      tags.set(t.bet_id, [...(tags.get(t.bet_id) ?? []), t.name]);
  }
  return rows.map((r) => ({
    id: r.id, bankrollId: r.bankroll_id, bookmakerId: r.bookmaker_id, placedAt: r.placed_at, type: r.type, side: r.side, status: r.status,
    sport: r.sport, country: r.country, competition: r.competition, event: r.event, market: r.market, selection: r.selection,
    odds: r.odds, stake: r.stake, freebet: !!r.freebet, live: !!r.live, commission: r.commission, bonus: r.bonus, cashout: r.cashout,
    payoutOverride: r.payout_override, systemSizes: r.system_sizes ? JSON.parse(r.system_sizes) : null, closingOdds: r.closing_odds,
    probability: r.probability, tipster: r.tipster, category: r.category, notes: r.notes, externalId: r.external_id, baxId: r.bax_id,
    risk: r.risk, potentialPayout: r.potential_payout, payout: r.payout, profit: r.profit, clv: r.clv, ev: r.ev,
    bookmaker: r.bookmaker, bankroll: r.bankroll, currency: r.currency, source: r.source, isDemo: !!r.is_demo, original: r.original ? JSON.parse(r.original) : null, leagueGuess: !!r.league_guess,
    legs: legs.get(r.id) ?? [], tags: tags.get(r.id) ?? [],
  }));
}
export function getBet(userId: number, id: number): BetView {
  const row = get<Row>(`${SELECT} WHERE b.user_id = ? AND b.id = ?`, userId, id);
  if (!row) throw new UserError("That bet no longer exists.", 404);
  return hydrate([row])[0];
}

/** Whether a single backs the over or the under of some line ("Over 2.5 goals", "Betis under 11.5 fouls"). Bet builders mix several picks, so they are neither. */
const LINE = `CASE WHEN b.type <> 'single' OR b.selection LIKE '% + %' THEN '' WHEN ' ' || lower(b.selection) GLOB '* over [0-9]*' THEN 'over' WHEN ' ' || lower(b.selection) GLOB '* under [0-9]*' THEN 'under' ELSE '' END`;
export interface Where { sql: string; params: Params }
/** The one place filters become SQL, shared by the bets table, every chart and exports. */
export function buildWhere(user: User, f: Filter, opts: { ignoreDates?: boolean } = {}): Where {
  const sql = ["b.user_id = ?"], params: Params = [user.id];
  const add = (s: string, ...p: Params) => { sql.push(s); params.push(...p); };
  if (!opts.ignoreDates) {
    const { from, to } = rangeBounds(f, user.settings.timezone);
    if (from !== null) add("b.placed_at >= ?", from);
    if (to !== null) add("b.placed_at < ?", to);
  }
  const list = (col: string, v?: (string | number)[]) => v?.length && add(`IFNULL(b.${col}, '') IN (${marks(v.length)})`, ...v);
  /** An accumulator fits when every one of its selections does. */
  const eachLeg = (v: string[] | undefined, one: (t: "b" | "l", x: string) => [string, ...Params]) => {
    if (!v?.length) return;
    const any = (t: "b" | "l") => v.map((x) => one(t, x)), join = (p: [string, ...Params][]) => `(${p.map((x) => x[0]).join(" OR ")})`, own = any("b"), legs = any("l");
    add(`CASE b.type WHEN 'single' THEN ${join(own)} ELSE NOT EXISTS (SELECT 1 FROM bet_legs l WHERE l.bet_id = b.id AND NOT ${join(legs)}) END`, ...own.flatMap((p) => p.slice(1)), ...legs.flatMap((p) => p.slice(1)));
  };
  const is = (t: string, col: string) => `IFNULL(${t}.${col}, '') = ?`;
  const inSport = (t: string, x: string, rest: (name: string) => [string, ...Params]): [string, ...Params] => {
    const { sport, name } = readToken(x), [sql, ...p] = rest(name);
    return sport === null ? [sql, ...p] : [`(${is(t, "sport")} AND ${sql})`, sport, ...p];
  };
  list("bankroll_id", f.bankroll); list("bookmaker_id", f.bookmaker); list("country", f.country); list("tipster", f.tipster); list("category", f.category);
  if (f.sport?.length) add(`(IFNULL(b.sport, '') IN (${marks(f.sport.length)}) OR b.type <> 'single' AND NOT EXISTS (SELECT 1 FROM bet_legs l WHERE l.bet_id = b.id AND IFNULL(l.sport, '') NOT IN (${marks(f.sport.length)})))`, ...f.sport, ...f.sport);
  eachLeg(f.market, (t, x) => inSport(t, x, (name) => [is(t, "market"), name]));
  eachLeg(f.competition, (t, x) => inSport(t, x, (name) => {
    if (!name.startsWith("@")) return [is(t, "competition"), name];
    const top = name === "@top" ? TOP[readToken(x).sport ?? "Football"] ?? [] : null;
    return top ? [`IFNULL(${t}.competition, '') IN (${marks(top.length)})`, ...top] : [is(t, "country"), name.slice(1)];
  }));
  list("type", f.type); list("status", f.status);
  if (f.tag?.length) add(`b.id IN (SELECT bt.bet_id FROM bet_tags bt JOIN tags t ON t.id = bt.tag_id WHERE t.user_id = ? AND t.name IN (${marks(f.tag.length)}))`, user.id, ...f.tag);
  if (f.side) add("b.side = ?", f.side);
  if (f.live) add("b.live = ?", Number(f.live));
  if (f.freebet) add("b.freebet = ?", Number(f.freebet));
  if (f.hasClosing) add(f.hasClosing === "1" ? "b.closing_odds IS NOT NULL" : "b.closing_odds IS NULL");
  if (f.line) add(`${LINE} = ?`, f.line);
  if (f.oddsMin !== undefined) add("b.odds >= ?", toOddsInt(f.oddsMin));
  if (f.oddsMax !== undefined) add("b.odds <= ?", toOddsInt(f.oddsMax));
  if (f.stakeMin !== undefined) add("b.stake >= ?", toMinor(f.stakeMin));
  if (f.stakeMax !== undefined) add("b.stake <= ?", toMinor(f.stakeMax));
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`;
    const cols = ["event", "selection", "market", "competition", "notes", "external_id", "tipster", "category"];
    add(`(${cols.map((c) => `b.${c} LIKE ? ESCAPE '\\'`).join(" OR ")} OR b.id = ? OR EXISTS (SELECT 1 FROM bet_legs l WHERE l.bet_id = b.id AND (l.selection LIKE ? ESCAPE '\\' OR l.market LIKE ? ESCAPE '\\')))`,
      ...cols.map(() => like), /^\d{1,15}$/.test(f.q) ? Number(f.q) : -1, like, like);
  }
  return { sql: sql.join(" AND "), params };
}

/** Whether closing odds or probabilities are part of how someone records bets now. A few on old bets would only bring up empty columns. */
export const usesPrices = (userId: number) => !!get("SELECT 1 FROM (SELECT closing_odds, probability FROM bets WHERE user_id = ? ORDER BY placed_at DESC LIMIT 100) WHERE closing_odds IS NOT NULL OR probability IS NOT NULL LIMIT 1", userId);

const SORT: Record<Exclude<ColumnKey, "tags">, string> = {
  placed_at: "b.placed_at", sport: "b.sport", competition: "b.competition", event: "b.event", market: "b.market", selection: "b.selection",
  bookmaker: "bm.name", bankroll: "br.name", type: "b.type", odds: "b.odds", stake: "b.stake", status: "b.status", payout: "b.payout", profit: "b.profit",
  closing_odds: "b.closing_odds", clv: "b.clv", ev: "b.ev", potential_payout: "b.potential_payout", tipster: "b.tipster", category: "b.category",
  country: "b.country", live: "b.live", notes: "b.notes", id: "b.id",
};
const TAG_SORT = "(SELECT group_concat(name) FROM (SELECT t.name FROM bet_tags bt JOIN tags t ON t.id = bt.tag_id WHERE bt.bet_id = b.id ORDER BY t.name))";

export function listBets(user: User, f: Filter, o: { sort?: string; dir?: string; page?: number; size?: number }) {
  const w = buildWhere(user, f);
  const total = get<{ n: number }>(`SELECT count(*) AS n FROM bets b WHERE ${w.sql}`, ...w.params)!.n;
  const key = o.sort === "tags" ? TAG_SORT : SORT[(o.sort ?? "placed_at") as keyof typeof SORT] ?? SORT.placed_at;
  const dir = o.dir === "asc" ? "ASC" : "DESC";
  const size = Math.min(Math.max(o.size || user.settings.pageSize, 1), 200);
  const page = Math.min(Math.max(o.page || 1, 1), Math.max(1, Math.ceil(total / size)));
  const rows = all<Row>(`${SELECT} WHERE ${w.sql} ORDER BY ${key} ${dir} NULLS LAST, b.id ${dir} LIMIT ? OFFSET ?`, ...w.params, size, (page - 1) * size);
  return { total, page, size, bets: hydrate(rows) };
}
export function betsFor(user: User, where: Where): BetView[] {
  return hydrate(all<Row>(`${SELECT} WHERE ${where.sql} ORDER BY b.placed_at DESC, b.id DESC`, ...where.params));
}

/* ---------- actions on many bets ---------- */
export const targetSchema = z.union([
  z.object({ ids: z.array(z.number().int()).min(1).max(50_000) }),
  z.object({ all: z.literal(true), query: z.string().max(10_000) }),
]);
export type Target = z.infer<typeof targetSchema>;
export function resolveTarget(user: User, t: Target, parse: (p: URLSearchParams) => Filter): number[] {
  const w = "ids" in t
    ? { sql: "b.user_id = ? AND b.id IN (SELECT value FROM json_each(?))", params: [user.id, JSON.stringify(t.ids)] as Params }
    : buildWhere(user, parse(new URLSearchParams(t.query)));
  return all<{ id: number }>(`SELECT b.id FROM bets b WHERE ${w.sql}`, ...w.params).map((r) => r.id);
}
export function deleteBets(userId: number, ids: number[]): number {
  return Number(run("DELETE FROM bets WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))", userId, JSON.stringify(ids)).changes);
}
export function duplicateBet(userId: number, id: number): number {
  const b = getBet(userId, id);
  return saveBet(userId, { ...b, placedAt: Date.now(), status: "pending", payoutOverride: null, cashout: null, closingOdds: null,
    legs: b.legs.map((l) => ({ ...l, status: "pending" })), source: "manual", externalId: null, baxId: null });
}

export const bulkSchema = z.object({
  status: z.enum(STATUSES).exclude(["cashed_out"]).optional(), bankrollId: z.number().int().optional(), bookmakerId: z.number().int().nullable().optional(),
  sport: text(80).optional(), country: text(80).optional(), competition: text().optional(), market: text().optional(),
  tipster: text(80).optional(), category: text(80).optional(), live: z.boolean().optional(),
  addTags: z.array(z.string().trim().min(1).max(60)).optional(), removeTags: z.array(z.string()).optional(),
}).strip();
export function bulkUpdate(userId: number, ids: number[], raw: z.infer<typeof bulkSchema>): number {
  const { addTags = [], removeTags = [], ...rest } = raw;
  const change = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
  const removed = new Set(removeTags.map((t) => t.toLowerCase()));
  return transaction(() => {
    for (const id of ids) {
      const b = getBet(userId, id);
      const next: BetDraft = { ...b, ...change, tags: [...b.tags.filter((t) => !removed.has(t.toLowerCase())), ...addTags] };
      if (b.type !== "single") { next.sport = b.sport; next.country = b.country; next.competition = b.competition; } // these follow from the selections
      if (raw.status) applyStatus(next, raw.status);
      saveBet(userId, next, id);
    }
    return ids.length;
  });
}
/** Sets a ticket's result as a whole, dropping any payout recorded for the earlier result. */
export function applyStatus(b: BetDraft, status: Status) {
  b.status = status;
  b.payoutOverride = null;
  if (status !== "cashed_out") b.cashout = null;
  const leg: LegStatus = status === "won" ? "won" : status === "void" ? "void" : "pending";
  b.legs = b.legs.map((l) => ({ ...l, status: leg }));
}
export const newTransferGroup = () => randomUUID();
