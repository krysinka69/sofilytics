import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { all, get, run } from "@/lib/server/db";
import { betSchema, bulkUpdate, buildWhere, deleteBets, duplicateBet, getBet, listBets, saveBet, usesPrices } from "@/lib/server/bets";
import { balanceSeries, bankrollsOf, bankrollSummary, breakdown, loadBets, overview, whatWorks } from "@/lib/server/analytics";
import { commitFile, ingestBax, ingestBookmaker, readFile, type BaxRow, type BridgeBet } from "@/lib/server/ingest";
import { loadDemo, removeDemo } from "@/lib/server/demo";
import { previousBounds, rangeBounds } from "@/lib/server/ranges";
import { computeMetrics } from "@/lib/engine/metrics";
import { settle } from "@/lib/engine/settle";
import { coverage, markCovered, syncLacks } from "@/lib/server/sync";
import { columnsFor, settingsSchema } from "@/lib/settings";
import type { User } from "@/lib/server/auth";

const user = (id: number, settings = {}): User => ({ id, email: `${id}@x`, isOwner: id === 1, settings: settingsSchema.parse(settings) });
const me = user(1), other = user(2);
beforeEach(() => {
  run("DELETE FROM users");
  for (const id of [1, 2]) {
    run("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, 'x', 0)", id, `${id}@x`);
    run("INSERT INTO bankrolls (id, user_id, name, currency, initial_balance, opened_at) VALUES (?, ?, 'Main', 'CZK', 100000, 0)", id, id);
    run("INSERT INTO bookmakers (id, user_id, name) VALUES (?, ?, 'Betano')", id, id);
  }
});
const at = Date.parse("2026-12-20T12:00:00Z");
const form = (o = {}) => betSchema.parse({ bankrollId: 1, bookmakerId: 1, placedAt: at, type: "single", status: "won", sport: "Football", event: "A - B", odds: "2.5", stake: "100", ...o });
const leg = (event: string, odds: string, status = "pending", sport = "Football") => ({ event, odds, status, sport });

describe("bets", () => {
  it("saves what the engine calculates", () => {
    const b = getBet(1, saveBet(1, form({ closingOdds: "2.4", tags: ["Derby"] })));
    expect(b).toMatchObject({ profit: 15000, payout: 25000, risk: 10000, tags: ["Derby"] });
    expect(b.clv).toBe(41667);
  });
  it("rejects bad input", () => {
    for (const bad of [{ odds: "0.9" }, { odds: "" }, { stake: "-1" }, { stake: "abc" }, { event: "" }, { status: "cashed_out" }, { type: "accumulator", legs: [leg("A", "2")] }, { type: "system", legs: [leg("A", "2"), leg("B", "2")], systemSizes: [3] }])
      expect(() => form(bad), JSON.stringify(bad)).toThrow();
  });
  it("counts an accumulator once, under its shared sport or Mixed", () => {
    saveBet(1, form({ type: "accumulator", status: "pending", odds: "", legs: [leg("A - B", "2", "won"), leg("C - D", "3", "won", "Tennis")] }));
    const { bets } = loadBets(me, {});
    expect(bets).toHaveLength(1);
    expect(bets[0]).toMatchObject({ sport: "Mixed", profit: 50000, status: "won" });
    expect(breakdown(me, bets, "sport").reduce((s, r) => s + r.metrics.netProfit, 0)).toBe(50000);
  });
  it("editing changes every statistic", () => {
    const id = saveBet(1, form());
    expect(overview(me, {}).metrics.netProfit).toBe(15000);
    saveBet(1, form({ status: "lost" }), id);
    expect(overview(me, {}).metrics.netProfit).toBe(-10000);
    deleteBets(1, [id]);
    expect(overview(me, {}).metrics.bets).toBe(0);
  });
  it("bulk results drop an old payout and settle accumulators", () => {
    const a = saveBet(1, form({ payoutOverride: "240" })), b = saveBet(1, form({ type: "accumulator", status: "pending", odds: "", legs: [leg("A", "2", "won"), leg("B", "3")] }));
    bulkUpdate(1, [a, b], { status: "won", addTags: ["x"] });
    expect([getBet(1, a).profit, getBet(1, b).profit, getBet(1, b).tags]).toEqual([15000, 50000, ["x"]]);
    bulkUpdate(1, [b], { status: "lost" });
    expect(getBet(1, b)).toMatchObject({ status: "lost", profit: -10000 });
    bulkUpdate(1, [b], { status: "pending" });
    expect(getBet(1, b)).toMatchObject({ status: "pending", profit: null });
  });
  it("a copy is a new open bet", () => {
    const id = saveBet(1, { ...form(), externalId: "T1" });
    expect(getBet(1, duplicateBet(1, id))).toMatchObject({ status: "pending", externalId: null, profit: null });
    expect(getBet(1, id).externalId).toBe("T1");
  });
  it("keeps users apart", () => {
    const id = saveBet(1, form());
    expect(() => getBet(2, id)).toThrow();
    expect(() => saveBet(2, form({ bankrollId: 2, bookmakerId: 2 }), id)).toThrow();
    expect(() => saveBet(2, form())).toThrow(); // somebody else's bankroll
    expect(deleteBets(2, [id])).toBe(0);
    expect(listBets(other, {}, {}).total).toBe(0);
  });
});

describe("filters", () => {
  it("combines, searches literally and sorts", () => {
    saveBet(1, form({ event: "100% - B", odds: "1.5" })); saveBet(1, form({ event: "1000 - B", odds: "3", live: true, tags: ["T"] }));
    const n = (f: Parameters<typeof listBets>[1]) => listBets(me, f, {}).total;
    expect([n({ q: "100%" }), n({ oddsMin: 2 }), n({ live: "1", tag: ["T"] }), n({ sport: ["Tennis"] }), n({ bookmaker: [1] })]).toEqual([1, 1, 1, 0, 2]);
    expect(listBets(me, {}, { sort: "odds", dir: "asc" }).bets.map((b) => b.odds)).toEqual([15000, 30000]);
    expect(listBets(me, {}, { sort: "odds; DROP TABLE bets" }).total).toBe(2);
    expect(buildWhere(me, { q: "x'; --" }).sql).not.toContain("x'");
  });
  it("uses local days and an equal previous period", () => {
    const now = Date.parse("2026-12-23T11:00:00Z"), b = rangeBounds({ range: "7d" }, "Europe/Prague", now);
    expect([b.fromDate, b.toDate]).toEqual(["2026-12-17", "2026-12-23"]);
    expect(new Date(b.from!).toISOString()).toBe("2026-12-16T23:00:00.000Z");
    expect(previousBounds(b, "Europe/Prague", now)).toMatchObject({ fromDate: "2026-12-10", toDate: "2026-12-16", to: b.from });
  });
});

describe("bankrolls and currencies", () => {
  it("deposits move the balance, never the profit", () => {
    saveBet(1, form());
    run("INSERT INTO transactions (user_id, bankroll_id, kind, amount, at) VALUES (1, 1, 'deposit', 50000, ?)", at + 1);
    run("INSERT INTO transactions (user_id, bankroll_id, kind, amount, at) VALUES (1, 1, 'withdrawal', -20000, ?)", at + 2);
    expect(bankrollSummary(bankrollsOf(1)[0])).toMatchObject({ balance: 145000, profit: 15000, deposits: 50000, withdrawals: 20000 });
    expect(balanceSeries(me, undefined).current).toBe(145000);
  });
  it("converts foreign bankrolls and says when it cannot", () => {
    run("INSERT INTO bankrolls (id, user_id, name, currency, opened_at) VALUES (9, 1, 'Euro', 'EUR', 0)");
    saveBet(1, form({ bankrollId: 9 }));
    expect(loadBets(me, {})).toMatchObject({ bets: [], unconverted: ["EUR"] });
    expect(loadBets(user(1, { fxRates: { EUR: "24.5" } }), {}).bets[0].profit).toBe(367500);
    expect(loadBets(user(1, { currency: "EUR" }), {}).bets[0].profit).toBe(15000);
  });
});

describe("file import", () => {
  const text = "Date;Event;Odds;Stake;Result;Bookmaker\n2026-01-01 10:00;A - B;2.0;100;Won;Betano\n2026-01-01 10:00;A - B;2.0;100;Won;Betano\n2026-01-02 10:00;C - D;2.0;100;Lost;NewBook\n";
  const map = { date: 0, event: 1, odds: 2, stake: 3, status: 4, bookmaker: 5 };
  it("imports identical real bets once each and nothing twice", () => {
    const first = readFile(me, text, ";", map, "dmy");
    expect(first.states).toEqual(["new", "new", "new"]);
    expect(commitFile(me, first.bets, first.states, 1, false).imported).toBe(3);
    const again = readFile(me, text, ";", map, "dmy");
    expect(again.states).toEqual(["duplicate", "duplicate", "duplicate"]);
    expect(commitFile(me, again.bets, again.states, 1, false)).toMatchObject({ imported: 0, skipped: 3 });
    expect(get("SELECT 1 FROM bookmakers WHERE user_id = 1 AND name = 'NewBook'")).toBeTruthy();
  });
  it("handles ten thousand rows", () => {
    const big = "Date;Event;Odds;Stake;Result;Bookmaker\n" + Array.from({ length: 10_000 }, (_, i) => `2026-01-0${1 + (i % 9)} 10:00;Team ${i} - B;1.9;100;${i % 2 ? "Won" : "Lost"};Betano`).join("\n");
    const r = readFile(me, big, ";", map, "dmy");
    expect(commitFile(me, r.bets, r.states, 1, false).imported).toBe(10_000);
    const start = performance.now();
    expect(overview(me, {}).metrics.bets).toBe(10_000);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe("bookmaker sync", () => {
  const ticket = (o: Partial<BridgeBet> = {}): BridgeBet => ({ id: "T1", bookie: "Betano", placed_ms: at, is_combo: false, stake: 100, odds: 2, state: "P", live: "", free: false, cashout: null, legs: [{ sport: "Football", event: "A - B", odds: 2, state: "", bt: "Match Winner", pick: "A", market: "Vítěz" }], ...o });
  const sync = (bets: BridgeBet[], results = {}, open: string[] = []) => ingestBookmaker(me, "Betano", 1, { bets, results, open });
  it("adds, then settles, then leaves alone", () => {
    expect(sync([ticket()], {}, ["T1"])).toMatchObject({ added: 1, open: 1 });
    const won = { T1: { state: "W", winnings: 200.03, stake: 100 } };
    expect(sync([ticket({ state: "W" })], won)).toMatchObject({ added: 0, settled: 1 });
    expect(all("SELECT status, profit FROM bets")).toEqual([{ status: "won", profit: 10003 }]);
    expect(sync([ticket({ state: "W" })], won)).toMatchObject({ added: 0, settled: 0, unchanged: 1 });
  });
  it("never overwrites a settled bet that disagrees", () => {
    saveBet(1, { ...form({ status: "lost", odds: "2" }), externalId: "T1" });
    expect(sync([], { T1: { state: "W", winnings: 200, stake: 100 } }).review).toHaveLength(1);
    expect(all("SELECT status FROM bets")).toEqual([{ status: "lost" }]);
  });
  it("does not count a bet it has just added as unchanged", () => {
    expect(sync([ticket({ state: "W" })], { T1: { state: "W", winnings: 200, stake: 100 } })).toMatchObject({ added: 1, unchanged: 0 });
  });
  it("starts where an imported file ends, and a shorter read does not hide the gap", () => {
    const DAY = 86_400_000, now = at + 60 * DAY;
    saveBet(1, form()); // from a file, without a ticket number
    const c = coverage(1, "betano", now);
    expect(c).toMatchObject({ base: at, from: at - DAY });
    sync([ticket({ id: "T9", placed_ms: now - DAY, state: "W" })]);
    markCovered(1, "betano", c.base, now - 7 * DAY, now, true); // the user chose the last 7 days
    expect(coverage(1, "betano", now).from).toBe(at - DAY);
    markCovered(1, "betano", c.base, c.from, now, false); // incomplete
    expect(coverage(1, "betano", now).from).toBe(at - DAY);
    markCovered(1, "betano", c.base, c.from, now, true);
    expect(coverage(1, "betano", now).from).toBe(now - DAY);
  });
  it("goes back for open bets, but not more than 90 days", () => {
    const DAY = 86_400_000, now = at + 100 * DAY;
    saveBet(1, form({ status: "pending" })); saveBet(1, form({ status: "pending", placedAt: at + 30 * DAY }));
    markCovered(1, "betano", at, at, now, true);
    expect(coverage(1, "betano", now)).toMatchObject({ stale: 1, from: at + 30 * DAY - DAY / 24 });
  });
  it("attaches a ticket number to one matching older bet, not to two", () => {
    saveBet(1, form({ odds: "2", status: "pending" }));
    expect(sync([ticket(), ticket({ id: "T2" })])).toMatchObject({ linked: 1, added: 1 });
  });
  it("sends unexplained results to review", () => {
    const r = sync([ticket({ state: null, hold: "paid 150 on a won ticket" })], { T1: { state: null, winnings: 150, stake: 100, hold: "paid 150 on a won ticket" } });
    expect(r).toMatchObject({ added: 0, review: [{ ticket: "T1", reason: "paid 150 on a won ticket" }] });
  });
  it("keeps the ticket's result when selections are missing or unmarked", () => {
    const two = [ticket().legs[0], { ...ticket().legs[0], event: "C - D", odds: 1.5 }];
    sync([ticket({ is_combo: true, odds: 3, state: "W", legs: two })], { T1: { state: "W", winnings: 300, stake: 100 } });
    sync([ticket({ id: "T2", is_combo: true, odds: 3, state: "L" })], { T2: { state: "L", winnings: 0, stake: 100 } });
    expect(all("SELECT type, status, profit FROM bets ORDER BY id")).toEqual([{ type: "accumulator", status: "won", profit: 20000 }, { type: "single", status: "lost", profit: -10000 }]);
  });
});

describe("Bet-Analytix sync", () => {
  const names = { bookmakers: { 152: "Betano" }, sports: { 1: "Football" }, markets: { 7: "Handicap" }, competitions: {}, categories: {}, tipsters: {} };
  const row = (o: Partial<BaxRow>): BaxRow => ({ id: 1, bet_ref: 0, date: at / 1000, bookmaker: "152", type: 1, sport: "1", live: 0, freebet: 0, label: "A - B", odds: "2.000", stake: "100.00", state: 1, profit: "100.00", bonus: null, competition: null, category: null, tipster: null, bet_type: "7", comment: "HC: A | ID T1", commission: null, closing: null, estimated_probability: null, ...o });
  it("imports once, keeps the stated profit, and counts money taken out by hand as a withdrawal", () => {
    const rows = [row({}), row({ id: 2, comment: null, profit: "99.50" }), row({ id: 3, type: 0, state: 10, label: "correction", profit: "-500.00", odds: "0", stake: "0", comment: null })];
    expect(ingestBax(me, 1, rows, names)).toMatchObject({ added: 2 });
    expect(ingestBax(me, 1, rows, names)).toMatchObject({ added: 0, unchanged: 2, review: [] });
    expect(computeMetrics(loadBets(me, {}).bets).netProfit).toBe(19950);
    expect(all("SELECT kind, amount FROM transactions")).toEqual([{ kind: "withdrawal", amount: -50000 }]);
    expect(bankrollSummary(bankrollsOf(1)[0])).toMatchObject({ withdrawals: 50000, adjustments: 0, mismatch: 0 });
    expect(all("SELECT external_id, selection, market FROM bets ORDER BY id")[0]).toEqual({ external_id: "T1", selection: "A", market: "Handicap" });
  });
  it("recognises bets already imported from a file, stray spaces and rounded odds included", () => {
    saveBet(1, form({ odds: "2", event: "A - B", notes: "kept", status: "pending" })); // no ticket number
    saveBet(1, form({ odds: "1.68", event: "C - D + E - F" }));
    const rows = [row({ label: " A -  B " }), row({ id: 2, label: "C - D + E - F", odds: "1.677", date: at / 1000 - 3 * 3600, comment: null, profit: "67.70" }), row({ id: 3, comment: null })];
    expect(ingestBax(me, 1, rows, names)).toMatchObject({ linked: 2, added: 1, settled: 1 });
    expect(all("SELECT external_id, notes FROM bets ORDER BY id")[0]).toEqual({ external_id: "T1", notes: "kept" });
    expect(ingestBax(me, 1, rows, names)).toMatchObject({ linked: 0, added: 0 });
  });
  it("a bookmaker sync recognises what came from Bet-Analytix", () => {
    ingestBax(me, 1, [row({})], names);
    expect(ingestBookmaker(me, "Betano", 1, { bets: [], results: { T1: { state: "W", winnings: 200, stake: 100 } }, open: [] })).toMatchObject({ unchanged: 1, review: [] });
  });
});

describe("demo data", () => {
  it("is consistent and leaves nothing behind", () => {
    saveBet(1, form());
    loadDemo(1);
    const ids = all<{ id: number }>("SELECT id FROM bets WHERE is_demo = 1");
    expect(ids).toHaveLength(356);
    for (const { id } of ids) { const b = getBet(1, id); expect(settle(b)).toMatchObject({ payout: b.payout, profit: b.profit, status: b.status }); }
    expect(new Set(all<{ status: string }>("SELECT DISTINCT status FROM bets").map((s) => s.status)).size).toBeGreaterThanOrEqual(6);
    removeDemo(1);
    expect(listBets(me, {}, {}).total).toBe(1);
    expect(bankrollsOf(1)).toHaveLength(1);
  });
});

describe("names and leagues", () => {
  const ticket = (o: Partial<BridgeBet>, legs: Partial<BridgeBet["legs"][number]>[]): BridgeBet => ({ id: "N1", bookie: "Fortuna", placed_ms: at, is_combo: legs.length > 1, stake: 100, odds: 2, state: "P", live: "", free: false, cashout: null,
    legs: legs.map((l) => ({ sport: "Football", event: "FC Barcelona - Real Sociedad", odds: 1.5, state: "", bt: "", pick: "", market: "", ...l })), ...o });
  const sync = (b: BridgeBet) => ingestBookmaker(me, "Fortuna", 1, { bets: [b], results: {}, open: [] });
  const bets = (q: object) => listBets(me, q, {}).total;
  it("stores a synced bet in English, with its league and the bookmaker's own words", () => {
    sync(ticket({}, [{ sport: "Basketball", event: "Zalgiris - Baskonia", bt: "Total Game Points", market: "Počet bodů (včetně prodloužení) 169.5", pick: "Počet bodů (včetně prodloužení) 169.5 : Více než 169.5", league: "Euroliga" }]));
    const b = getBet(1, listBets(me, {}, {}).bets[0].id);
    expect(b).toMatchObject({ market: "Total Game Points", selection: "Over 169.5 points", competition: "EuroLeague", country: "Europe", leagueGuess: false });
    expect(b.original?.selection).toBe("Počet bodů (včetně prodloužení) 169.5 : Více než 169.5");
  });
  it("files 3x3 games under their own sport, though bookmakers call them basketball", () => {
    sync(ticket({}, [{ sport: "Basketball", event: "Amsterdam 3x3 vs Cibona3x3", market: "Vítěz zápasu", pick: "Amsterdam 3x3" }, { sport: "Basketball", event: "Zalgiris - Baskonia", market: "Vítěz zápasu", pick: "Zalgiris" }]));
    const b = getBet(1, listBets(me, {}, {}).bets[0].id);
    expect([b.sport, ...b.legs.map((l) => l.sport)]).toEqual(["Mixed", "Basketball 3x3", "Basketball"]);
  });
  it("works a league out from the teams until the bookmaker names it, and never overrides the user", () => {
    const b = ticket({}, [{ event: "Bologna FC - US Palermo", bt: "Match Winner (1X2)", market: "Výsledek zápasu", pick: "Výsledek zápasu: 1" }]);
    sync(b);
    const id = listBets(me, {}, {}).bets[0].id;
    expect(getBet(1, id)).toMatchObject({ competition: "Coppa Italia", leagueGuess: true, selection: "Bologna FC" });
    expect(sync({ ...b, legs: [{ ...b.legs[0], league: "1. Itálie" }] })).toMatchObject({ added: 0, named: 1 });
    expect(getBet(1, id)).toMatchObject({ competition: "Serie A", country: "Italy", leagueGuess: false });
    saveBet(1, { ...form({ event: "Bologna FC - US Palermo", competition: "Club friendly", selection: "Mine" }), bookmakerId: getBet(1, id).bookmakerId }, id);
    expect(sync({ ...b, legs: [{ ...b.legs[0], league: "2. Itálie", market: "Vítěz zápasu" }] })).toMatchObject({ named: 0 });
    expect(getBet(1, id)).toMatchObject({ competition: "Club friendly", selection: "Mine", externalId: "N1" });
  });
  it("keeps one sport's markets and leagues apart from another's", () => {
    saveBet(1, form({ market: "Draw No Bet", event: "Chelsea - Arsenal" }));
    saveBet(1, form({ market: "Draw No Bet", sport: "Handball", event: "Gaia - Boa Hora" }));
    saveBet(1, form({ market: "Draw No Bet", event: "Cadiz - Eibar" }));
    expect([bets({ market: ["Draw No Bet"] }), bets({ market: ["Football|Draw No Bet"] }), bets({ market: ["Handball|Draw No Bet"] })]).toEqual([3, 2, 1]);
    expect([bets({ competition: ["Football|@top"] }), bets({ competition: ["Football|@Spain"] }), bets({ competition: ["Football|Premier League"] }), bets({ competition: ["Handball|@Spain"] })]).toEqual([1, 1, 1, 0]);
  });
  it("counts an accumulator only when every selection fits", () => {
    const acca = (...events: [string, string][]) => saveBet(1, form({ type: "accumulator", odds: "4", legs: events.map(([event, sport]) => ({ ...leg(event, "2", "pending", sport), market: "Draw No Bet" })) }));
    acca(["Chelsea - Arsenal", "Football"], ["Cadiz - Eibar", "Football"]); acca(["Chelsea - Arsenal", "Football"], ["Gaia - Boa Hora", "Handball"]);
    expect(getBet(1, listBets(me, { sport: ["Football"] }, {}).bets[0].id).legs.map((l) => l.competition)).toEqual(["Premier League", "LaLiga 2"]);
    expect([bets({ competition: ["Football|@England"] }), bets({ competition: ["Football|@England", "Football|@Spain"] }), bets({ market: ["Football|Draw No Bet"] }), bets({ sport: ["Football", "Handball"] })]).toEqual([0, 1, 1, 2]);
  });
});

describe("what works", () => {
  const add = (n: number, o = {}) => { for (let i = 0; i < n; i++) saveBet(1, form({ placedAt: at + i, ...o })); };
  const rows = (list: { label: string; note: string; bets: number }[]) => list.map((c) => [c.label, c.note, c.bets]);
  it("ranks markets by their own names, one row for each sport, and nothing else among them", () => {
    add(20, { market: "Handicap", sport: "Basketball", odds: "1.9", selection: "A -4.5" });
    add(12, { market: "Handicap", sport: "Handball", status: "lost", selection: "A -1.5" });
    add(15, { market: "Total Goals", selection: "Over 2.5 goals", status: "lost" }); add(5, { market: "Total Goals", selection: "Under 2.5 goals", status: "lost" });
    add(14, { market: "Card Markets", selection: "Over 4.5 cards", status: "lost" });
    add(11, { market: "Total Shots", selection: "Under 22.5 shots" });
    add(9, { market: "Draw No Bet", odds: "3.5" }); // one short of enough
    add(30, { market: "Other", odds: "3.5" }); add(12, { type: "accumulator", odds: "", legs: [leg("A - B", "1.5", "won"), leg("C - D", "1.4", "won")] });
    const { market, atLeast } = whatWorks(loadBets(me, {}).bets);
    expect(atLeast).toBe(10);
    expect(rows(market.best)).toEqual([["Handicap", "Basketball", 20], ["Total Shots", "Football", 11]]);
    expect(rows(market.worst)).toEqual([["Total Goals", "Football", 20], ["Card Markets", "Football", 14], ["Handicap", "Handball", 12]]);
  });
  it("ranks leagues apart from markets, and links every row to exactly its bets", () => {
    add(20, { market: "Total Goals", competition: "LaLiga", country: "Spain", odds: "2.4" });
    add(12, { market: "Team Fouls", competition: "Premier League", country: "England", status: "lost" });
    add(12, { market: "Match Winner", sport: "Darts", competition: "Premier League", status: "lost", stake: "50" });
    add(25, { type: "accumulator", status: "pending", odds: "", legs: [leg("A - B", "1.5", "won"), leg("C - D", "1.4", "won")] });
    const { market, league } = whatWorks(loadBets(me, {}).bets);
    expect([rows(league.best), rows(league.worst)]).toEqual([[["LaLiga", "Spain", 20]], [["Premier League", "England", 12], ["Premier League", "Darts", 12]]]);
    for (const c of [market, league].flatMap((x) => [...x.best, ...x.worst])) expect([c.label, computeMetrics(loadBets(me, c.filter).bets).netProfit, listBets(me, c.filter, {}).total]).toEqual([c.label, c.profit, c.bets]);
  });
  it("tells overs from unders, but not in a bet builder", () => {
    for (const selection of ["Over 2.5 goals", "Betis under 11.5 fouls", "Player 1+ fouls + over 1.5 cards", "Dover 2"]) saveBet(1, form({ selection }));
    expect((["over", "under"] as const).map((line) => listBets(me, { line }, {}).bets.map((b) => b.selection))).toEqual([["Over 2.5 goals"], ["Betis under 11.5 fouls"]]);
  });
});

describe("settings", () => {
  it("aims for 10% ROI until told otherwise, also for settings saved before there was a goal", () => {
    expect(settingsSchema.parse({ currency: "EUR" }).roiGoal).toBe(10);
    expect(settingsSchema.parse({ roiGoal: null }).roiGoal).toBeNull();
    for (const roiGoal of [0, -5, 101, "10"]) expect(settingsSchema.safeParse({ roiGoal }).success, String(roiGoal)).toBe(false);
  });
  it("leaves bets from a file without times out of the hours", () => {
    const { bets, states } = readFile(me, "date;event;odds;stake;result\n8.5.2026;A - B;2;100;won\n8.5.2026 14:30;C - D;2;100;won\n", ";", { date: 0, event: 1, odds: 2, stake: 3, status: 4 }, "dmy");
    commitFile(me, bets, states, 1, false);
    saveBet(1, form({ placedAt: Date.parse("2026-05-07T22:00:00Z") })); // really placed at midnight
    const hours = breakdown(me, loadBets(me, {}).bets, "hour").filter((r) => r.metrics.bets);
    expect(hours.map((r) => [r.key, r.metrics.bets])).toEqual([["0", 1], ["14", 1]]);
  });
  it("counts closing odds as in use only while recent bets have them", () => {
    saveBet(1, form({ closingOdds: "1.9", placedAt: at - 1000 }));
    expect(usesPrices(1)).toBe(true);
    for (let i = 0; i < 100; i++) saveBet(1, form({ placedAt: at + i }));
    expect(usesPrices(1)).toBe(false);
    saveBet(1, form({ closingOdds: "1.9", placedAt: at + 1000 }));
    expect(usesPrices(1)).toBe(true);
  });
  it("offers the price columns only once there is a price", () => {
    const keys = (priced: boolean) => columnsFor(priced).map((c) => c[0]);
    expect(keys(true).filter((k) => !keys(false).includes(k))).toEqual(["closing_odds", "clv", "ev"]);
  });
});
describe("setting up sync", () => {
  it("is ready only when betano.py, Python and a finished install are there", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "sofilytics-")), pack = path.join(dir, ".venv/lib/python3.14/site-packages/playwright-1.63.0.dist-info");
    try {
      expect(syncLacks(dir)).toBe("files");
      writeFileSync(path.join(dir, "betano.py"), "");
      expect(syncLacks(dir)).toBe("python");
      mkdirSync(path.join(dir, ".venv/bin"), { recursive: true });
      writeFileSync(path.join(dir, ".venv/bin/python"), "");
      mkdirSync(pack, { recursive: true });
      expect(syncLacks(dir)).toBe("python");
      writeFileSync(path.join(pack, "RECORD"), "");
      expect(syncLacks(dir, false)).toBe("python");
      expect(syncLacks(dir, true)).toBeNull();
    } finally { rmSync(dir, { recursive: true }); }
  });
});
