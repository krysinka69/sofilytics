import "server-only";
import { all, get, run, transaction } from "./db";
import { applyStatus, bookmakerId, describeLegs, getBet, saveBet, type BetDraft, type BetView, type LegDraft, type Original } from "./bets";
import type { User } from "./auth";
import { mapRows, isBetAnalytix, type Mapping, type DateOrder, type ParsedBet, type RowError } from "../import/map";
import { parseCsv, type CsvRow } from "../import/csv";
import { toMinor, toOddsInt } from "../engine/money";
import { settle, type LegStatus, type Status } from "../engine/settle";
import { localParts } from "../engine/time";
import { readLeague } from "../leagues";
import { englishPick, withoutCode } from "../picks";

/* ---------- files ---------- */
export type RowState = "new" | "duplicate";
export function readFile(user: User, text: string, delimiter: string, mapping: Mapping, dateOrder: DateOrder) {
  const [header, ...rows] = parseCsv(text, delimiter) as [CsvRow | undefined, ...CsvRow[]];
  const { bets, errors } = mapRows(rows, mapping, { timezone: user.settings.timezone, dateOrder, betAnalytix: isBetAnalytix(header?.cells ?? []) });
  return { bets, errors, states: markDuplicates(user.id, bets) };
}

/** Sources differ in stray spaces and capitals, which must not make one bet look like two. */
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const plainName = (s: string) => tidy(s).toLowerCase();
const signature = (bookmaker: string | null, placedAt: number, event: string, odds: number, stake: number) =>
  `${(bookmaker ?? "").toLowerCase()}|${Math.floor(placedAt / 60_000)}|${plainName(event)}|${Math.round(odds / 10)}|${stake}`;

/**
 * A row repeats a stored bet when its bookmaker and ticket ID match, or, without an ID on both sides, when bookmaker, minute,
 * event, odds and stake do. Matches are used up one by one, so two identical real bets stay two bets.
 */
export function markDuplicates(userId: number, bets: ParsedBet[]): RowState[] {
  const tickets = new Set<string>(), sigs = new Map<string, (string | null)[]>();
  for (const r of all<{ bookmaker: string | null; placed_at: number; event: string; odds: number; stake: number; external_id: string | null }>(
    "SELECT bm.name AS bookmaker, b.placed_at, b.event, b.odds, b.stake, b.external_id FROM bets b LEFT JOIN bookmakers bm ON bm.id = b.bookmaker_id WHERE b.user_id = ? AND b.is_demo = 0", userId)) {
    if (r.external_id) tickets.add(`${(r.bookmaker ?? "").toLowerCase()}|${r.external_id}`);
    const s = signature(r.bookmaker, r.placed_at, r.event, r.odds, r.stake);
    sigs.set(s, [...(sigs.get(s) ?? []), r.external_id]);
  }
  return bets.map((b) => {
    if (b.externalId) {
      const key = `${(b.bookmaker ?? "").toLowerCase()}|${b.externalId}`;
      if (tickets.has(key)) return "duplicate";
      tickets.add(key);
    }
    const stored = sigs.get(signature(b.bookmaker, b.placedAt, b.legs.length ? describeLegs(b.legs).event : b.event, b.odds, b.stake));
    const i = stored?.findIndex((id) => !id || !b.externalId) ?? -1;
    if (i < 0) return "new";
    stored!.splice(i, 1);
    return "duplicate";
  });
}

/** Bookmakers file 3x3 games under basketball; the "3x3" in a team name tells them apart. */
const sportOf = (sport: string | null, event: string) => (sport === "Basketball" && /3x3/i.test(event) ? "Basketball 3x3" : sport);
/** English names for a market and pick, with the wording they came in kept beside them. */
const inEnglish = (sport: string | null, event: string, original: Original) => ({ ...englishPick({ sport, event, ...original }), original: original.market || original.selection ? original : null });
/** Rows of a file, shown and stored with English markets and picks. */
export function englishRow(b: ParsedBet): ParsedBet & { original?: Original | null; legs: LegDraft[] } {
  const one = <T extends { sport: string | null; event: string; market: string | null; selection: string | null }>(x: T) => ({ ...x, sport: sportOf(x.sport, x.event), ...inEnglish(x.sport, x.event, { market: x.market, selection: withoutCode(x.selection) }) });
  return { ...(b.legs.length ? b : one(b)), legs: b.legs.map(one) };
}
function toDraft(userId: number, row: ParsedBet, bankrollId: number, source: string): BetDraft {
  const b = englishRow(row);
  return { ...b, ...(b.legs.length ? describeLegs(b.legs) : {}), bankrollId, bookmakerId: bookmakerId(userId, b.bookmaker), systemSizes: null, source };
}
export function commitFile(user: User, bets: ParsedBet[], states: RowState[], bankrollId: number, withDuplicates: boolean) {
  let imported = 0, skipped = 0;
  const errors: RowError[] = [];
  transaction(() => {
    const seen = new Set<string>();
    bets.forEach((b, i) => {
      if (states[i] === "duplicate" && !withDuplicates) { skipped++; return; }
      const draft = toDraft(user.id, b, bankrollId, "csv");
      if (draft.externalId) {
        const key = `${draft.bookmakerId}|${draft.externalId}`;
        if (seen.has(key) || get("SELECT 1 FROM bets WHERE user_id = ? AND bookmaker_id IS ? AND external_id = ?", user.id, draft.bookmakerId, draft.externalId)) {
          errors.push({ line: b.line, message: `Ticket ${draft.externalId} is already stored; a ticket ID can only be used once`, raw: b.event });
          return;
        }
        seen.add(key);
      }
      saveBet(user.id, draft); imported++;
    });
  });
  return { imported, skipped, errors };
}

/* ---------- live sources ---------- */
export interface BridgeLeg { sport: string; event: string; odds: number; state: string; bt: string; pick: string; market: string; league?: string | null; region?: string | null }
export interface BridgeBet { id: string; bookie: string; placed_ms: number; is_combo: boolean; stake: number; odds: number; state: string | null; live: string; free: boolean; cashout: number | null; legs: BridgeLeg[]; hold?: string }
export interface BridgeResult { state: string | null; winnings: number | null; stake: number; hold?: string; legs?: { odds: number; state: string }[] | null }
export interface BaxRow {
  id: number | string; bet_ref: number | string | null; date: number; bookmaker: string | null; type: number | string; system?: unknown; sport: string | null; live: number; freebet: number;
  label: string; odds: string | number; stake: string | number; state: number | string; profit: string | number | null; bonus: string | number | null; competition: string | null; category: string | null;
  tipster: string | null; bet_type: string | null; comment: string | null; note?: string | null; commission: string | number | null; closing: string | number | null; estimated_probability: string | number | null; cashout?: string | number | null;
}
export interface Report { added: number; settled: number; unchanged: number; linked: number; open: number; /** stored bets that got a league or a fuller name */ named: number; review: { ticket: string; label: string; reason: string }[] }
const emptyReport = (): Report => ({ added: 0, settled: 0, unchanged: 0, linked: 0, open: 0, named: 0, review: [] });

const STATE: Record<string, Status> = { P: "pending", W: "won", L: "lost", R: "void", HW: "half_won", HL: "half_lost", CASH: "cashed_out" };
const legState = (s: string | null | undefined) => (s && s !== "CASH" ? STATE[s] ?? "pending" : "pending") as LegStatus;

const originalOf = (l: BridgeLeg): Original => ({ market: l.market || null, selection: l.pick || null, known: l.bt || null });
const leagueOf = (l: BridgeLeg) => (l.league ? readLeague(l.sport || null, l.league, l.region) : { country: null, competition: null });
/** Gives a stored bet the league and the fuller wording a later read brings, but never touches what the user has changed. */
function refine(id: number, legs: BridgeLeg[]): boolean {
  interface Stored { id: number; sport: string | null; country: string | null; competition: string | null; event: string; market: string | null; selection: string | null; original: string | null; league_guess: number }
  const columns = "id, sport, country, competition, event, market, selection, original, league_guess", own = all<Stored>(`SELECT ${columns} FROM bet_legs WHERE bet_id = ? ORDER BY position`, id);
  const table = own.length ? "bet_legs" : "bets", rows = own.length ? own : all<Stored>(`SELECT ${columns} FROM bets WHERE id = ?`, id);
  if (rows.length !== legs.length) return false;
  let changed = false;
  rows.forEach((r, i) => {
    const l = legs[i], league = leagueOf(l), next = { ...r }, was = r.original ? JSON.parse(r.original) as Original : null, raw = originalOf(l);
    if (plainName(r.event) !== plainName(l.event || "Unknown event")) return;
    if (league.competition && (!r.competition || r.league_guess)) Object.assign(next, { ...league, league_guess: 0 });
    // Bets stored before the wording was kept hold only the pick and one market name.
    const sameText = was && was.selection === raw.selection && (was.market === raw.market || was.market === (raw.known || raw.market));
    if (sameText && JSON.stringify(was) !== JSON.stringify(raw)) {
      const before = englishPick({ sport: r.sport, event: r.event, ...was });
      if (before.market === r.market && before.selection === r.selection) Object.assign(next, englishPick({ sport: r.sport, event: r.event, ...raw }), { original: JSON.stringify(raw) });
    }
    if (JSON.stringify(next) === JSON.stringify(r)) return;
    run(`UPDATE ${table} SET country = ?, competition = ?, league_guess = ?, market = ?, selection = ?, original = ? WHERE id = ?`, next.country, next.competition, next.league_guess, next.market, next.selection, next.original, r.id);
    changed ||= next.competition !== r.competition || next.market !== r.market || next.selection !== r.selection;
  });
  if (changed && own.length) { const d = describeLegs(getLegs(id)); run("UPDATE bets SET country = ?, competition = ? WHERE id = ?", d.country, d.competition, id); }
  return changed;
}
const getLegs = (id: number) => all<LegDraft>("SELECT sport, country, competition, event, market, selection, odds, status FROM bet_legs WHERE bet_id = ? ORDER BY position", id);

/** What the bookmaker paid, when its answer proves it. Lost and void tickets need no amount. */
function paidAmount(state: string | null, winnings: number | null | undefined): number | null {
  return winnings != null && ["W", "HW", "HL"].includes(state ?? "") ? toMinor(winnings) : null;
}

export function ingestBookmaker(user: User, name: string, bankrollId: number, data: { bets: BridgeBet[]; results: Record<string, BridgeResult>; open: string[] }): Report {
  const report = emptyReport(), review = (ticket: string, label: string, reason: string) => report.review.push({ ticket, label, reason });
  return transaction(() => {
    const bm = bookmakerId(user.id, name)!;
    const stored = all<{ id: number; external_id: string | null; placed_at: number; event: string; odds: number; stake: number }>(
      "SELECT id, external_id, placed_at, event, odds, stake FROM bets WHERE user_id = ? AND bookmaker_id = ? AND is_demo = 0", user.id, bm);
    const byTicket = new Map(stored.filter((r) => r.external_id).map((r) => [r.external_id!, r.id]));
    const day = (ms: number) => localParts(ms, user.settings.timezone).date;
    const unlinked = stored.filter((r) => !r.external_id), fresh = new Set<string>();

    for (const b of data.bets) {
      if (byTicket.has(b.id)) { if (refine(byTicket.get(b.id)!, b.legs)) report.named++; continue; }
      const result = data.results[b.id];
      const label = b.legs.map((l) => l.event).join(" + ");
      // The reader may hold a won combo back as pending; the result says what really happened.
      const state = b.state === "P" && result?.state ? result.state : b.state;
      if (!state || !STATE[state]) { review(b.id, label, b.hold ?? "The bookmaker's result is not recognised; add this bet by hand"); continue; }
      if (!b.legs.length || !(b.odds >= 1) || !(b.stake >= 0)) { review(b.id, label, "Incomplete ticket; add this bet by hand"); continue; }
      const legStates = b.legs.length === result?.legs?.length ? result.legs.map((l) => l.state) : b.legs.map((l) => l.state);
      const legs: LegDraft[] = b.legs.map((l, i) => ({ sport: sportOf(l.sport || null, l.event || ""), ...leagueOf(l), event: l.event || "Unknown event", ...inEnglish(l.sport || null, l.event || "", originalOf(l)),
        odds: toOddsInt(Math.max(1, l.odds || 1)), status: legState(legStates[i]) }));
      const combo = b.is_combo && legs.length >= 2, first = legs[0];
      const draft: BetDraft = {
        bankrollId, bookmakerId: bm, placedAt: b.placed_ms, type: combo ? "accumulator" : "single", side: "back", status: STATE[state],
        ...(combo ? { ...describeLegs(legs), market: null, selection: null } : { event: first.event, sport: first.sport, country: first.country ?? null, competition: first.competition, market: first.market, selection: first.selection, original: first.original }),
        odds: toOddsInt(b.odds), stake: toMinor(b.stake), freebet: b.free, live: b.live === "Yes", commission: null, bonus: null, cashout: state === "CASH" ? toMinor(b.cashout ?? result?.winnings ?? 0) : null,
        payoutOverride: paidAmount(state, result?.winnings), systemSizes: null, closingOdds: null, probability: null, tipster: null, category: null, notes: null, tags: [],
        legs: combo ? legs : [], source: name.toLowerCase(), externalId: b.id,
      };
      if (combo) reconcileLegs(draft);
      if (b.is_combo && !combo) { draft.notes = "Accumulator: the bookmaker's history lists only its first selection."; draft.tags = ["Accumulator"]; }
      if (b.hold) draft.notes = [draft.notes, b.hold].filter(Boolean).join("\n");
      // An older hand-entered or imported bet without a ticket number is the same bet: attach the number instead of adding a copy.
      const twin = unlinked.findIndex((r) => day(r.placed_at) === day(b.placed_ms) && Math.abs(r.odds - draft.odds) <= 60 && r.stake === draft.stake && plainName(r.event) === plainName(draft.event));
      if (twin >= 0) {
        const id = unlinked.splice(twin, 1)[0].id;
        run("UPDATE bets SET external_id = ? WHERE id = ?", b.id, id);
        byTicket.set(b.id, id); report.linked++;
        continue;
      }
      byTicket.set(b.id, saveBet(user.id, draft)); report.added++; fresh.add(b.id);
    }

    for (const [ticket, id] of byTicket) {
      const r = data.results[ticket];
      const bet = getBet(user.id, id);
      if (!r) { if (bet.status === "pending" && data.open.includes(ticket)) report.open++; continue; }
      if (!r.state || !STATE[r.state]) { if (bet.status === "pending") review(ticket, bet.event, r.hold ?? "Result not recognised"); continue; }
      const next = settledDraft(bet, STATE[r.state], r.state === "CASH" ? toMinor(r.winnings ?? 0) : null, paidAmount(r.state, r.winnings), r.legs?.map((l) => legState(l.state)));
      if (toMinor(r.stake) !== bet.stake) { review(ticket, bet.event, `Stake differs: stored ${bet.stake / 100}, bookmaker ${r.stake}`); continue; }
      const after = settle(next);
      if (bet.status === "pending") { saveBet(user.id, next, id); report.settled++; }
      // Up to one thousandth of the stake is odds rounding, not a different result.
      else if (Math.abs((after.profit ?? 0) - (bet.profit ?? 0)) > 2 + bet.stake * 0.001) review(ticket, bet.event, `Stored profit ${(bet.profit ?? 0) / 100}, bookmaker says ${(after.profit ?? 0) / 100}. Nothing was changed.`);
      else if (!fresh.has(ticket)) report.unchanged++;
    }
    return report;
  });
}

/** The ticket's own result decides. Selections that contradict it were incomplete, so they are left unmarked. */
function reconcileLegs(b: BetDraft) {
  if (settle(b).status !== b.status) b.legs = b.legs.map((l) => ({ ...l, status: "pending" }));
}
function settledDraft(bet: BetView, status: Status, cashout: number | null, paid: number | null, legs?: LegStatus[]): BetDraft {
  const next: BetDraft = { ...bet };
  applyStatus(next, status);
  next.cashout = cashout; next.payoutOverride = paid;
  if (legs && legs.length === next.legs.length) {
    const marked = { ...next, legs: next.legs.map((l, i) => ({ ...l, status: legs[i] })) };
    if (settle(marked).status === status) return marked;
  }
  return next;
}

const BAX_STATE: Record<string, Status> = { 0: "pending", 1: "won", 2: "lost", 3: "void", 4: "half_won", 5: "half_lost", 6: "cashed_out" };
export interface BaxNames { bookmakers: Record<string, string>; sports: Record<string, string>; markets: Record<string, string>; competitions: Record<string, string>; categories: Record<string, string>; tipsters: Record<string, string> }

export function ingestBax(user: User, bankrollId: number, rows: BaxRow[], names: BaxNames): Report {
  const report = emptyReport();
  const name = (map: Record<string, string>, id: unknown) => (id === null || id === undefined || id === "" || String(id) === "0" ? null : map[String(id)] ?? null);
  const legsOf = new Map<string, BaxRow[]>();
  for (const r of rows) if (String(r.bet_ref ?? "0") !== "0") legsOf.set(String(r.bet_ref), [...(legsOf.get(String(r.bet_ref)) ?? []), r]);
  return transaction(() => {
    const parents = rows.filter((r) => String(r.bet_ref ?? "0") === "0");
    const drafts: { row: BaxRow; draft: BetDraft }[] = [];
    for (const r of parents) {
      const status = BAX_STATE[String(r.state)];
      const review = (reason: string) => report.review.push({ ticket: String(r.id), label: r.label, reason });
      if (String(r.type) === "0" && Number(r.profit)) {
        // Money put in or taken out by hand, not a bet: it moves the bankroll but is kept out of betting profit.
        const kind = Number(r.profit) < 0 ? "withdrawal" : "deposit", note = `Bet-Analytix #${r.id}: ${r.label}`.slice(0, 500);
        if (!get("SELECT 1 FROM transactions WHERE user_id = ? AND note = ?", user.id, note)) {
          run("INSERT INTO transactions (user_id, bankroll_id, kind, amount, at, note) VALUES (?, ?, ?, ?, ?, ?)", user.id, bankrollId, kind, toMinor(r.profit!), Number(r.date) * 1000, note);
          review(`Manual entry of ${r.profit} saved as a ${kind}. It changes the balance, not your betting profit.`);
        }
        continue;
      }
      if (!status) { review(`Bet-Analytix state ${r.state} is not recognised`); continue; }
      const comment = splitBaxComment(r);
      const legs: LegDraft[] = (legsOf.get(String(r.id)) ?? []).sort((a, b) => Number(a.id) - Number(b.id)).map((l) => ({
        sport: sportOf(name(names.sports, l.sport), l.label ?? ""), competition: name(names.competitions, l.competition), event: tidy(l.label ?? "") || "Unknown event",
        ...inEnglish(name(names.sports, l.sport), l.label ?? "", { market: name(names.markets, l.bet_type), selection: withoutCode(l.comment || l.note || null) }), odds: toOddsInt(Math.max(1, Number(l.odds) || 1)), status: (BAX_STATE[String(l.state)] ?? "pending") as LegStatus }));
      const combo = legs.length >= 2;
      const amount = (v: unknown) => (v === null || v === undefined || v === "" || Number(v) === 0 ? null : Number(v));
      const draft: BetDraft = {
        bankrollId, bookmakerId: bookmakerId(user.id, name(names.bookmakers, r.bookmaker)), placedAt: Number(r.date) * 1000, type: combo ? "accumulator" : "single", side: "back", status,
        country: null, ...(combo ? { ...describeLegs(legs), market: null, selection: null }
          : { event: tidy(r.label ?? "") || "Unknown event", sport: sportOf(name(names.sports, r.sport), r.label ?? ""), competition: name(names.competitions, r.competition), ...inEnglish(name(names.sports, r.sport), r.label ?? "", { market: name(names.markets, r.bet_type), selection: withoutCode(comment.selection) }) }),
        odds: toOddsInt(Math.max(1, Number(r.odds) || 1)), stake: toMinor(r.stake || 0), freebet: !!Number(r.freebet), live: !!Number(r.live), commission: null, bonus: amount(r.bonus) ? toMinor(r.bonus!) : null,
        cashout: null, payoutOverride: null, systemSizes: null, closingOdds: amount(r.closing) ? toOddsInt(r.closing!) : null, probability: amount(r.estimated_probability) ? String(r.estimated_probability) : null,
        tipster: name(names.tipsters, r.tipster), category: name(names.categories, r.category), notes: null, tags: [], legs: combo ? legs : [], source: "bax", externalId: comment.ticket, baxId: String(r.id),
      };
      if (status !== "pending" && r.profit !== null && r.profit !== "") {
        // Bet-Analytix's own profit is kept, so totals here match totals there.
        if (combo) reconcileLegs(draft);
        const paid = Math.max(0, settle({ ...draft, cashout: 0 }).risk + toMinor(r.profit));
        if (status === "cashed_out") draft.cashout = paid;
        else if (paid !== settle(draft).payout) draft.payoutOverride = paid;
      } else if (combo) reconcileLegs(draft);
      drafts.push({ row: r, draft });
    }
    const stored = all<{ id: number; bax_id: string | null; bookmaker_id: number | null; external_id: string | null; placed_at: number; event: string; odds: number; stake: number }>(
      "SELECT id, bax_id, bookmaker_id, external_id, placed_at, event, odds, stake FROM bets WHERE user_id = ? AND is_demo = 0", user.id);
    const byBax = new Map(stored.filter((s) => s.bax_id).map((s) => [s.bax_id!, s.id]));
    const byTicket = new Map(stored.filter((s) => s.external_id).map((s) => [`${s.bookmaker_id}|${s.external_id}`, s.id]));
    // Three passes, surest first, so a loose match can never take a bet that a later row matches by number.
    const found = new Map<BetDraft, number>(), used = new Set<number>();
    const claim = (draft: BetDraft, id: number | undefined) => { if (id !== undefined && !found.has(draft)) { found.set(draft, id); used.add(id); } };
    for (const { draft } of drafts) claim(draft, byBax.get(draft.baxId!) ?? (draft.externalId ? byTicket.get(`${draft.bookmakerId}|${draft.externalId}`) : undefined));
    const day = (ms: number) => localParts(ms, user.settings.timezone).date;
    const pool = new Map<string, typeof stored>(), key = (bookmaker: number | null, at: number, event: string, stake: number) => `${bookmaker}|${day(at)}|${plainName(event)}|${stake}`;
    for (const s of stored) if (!s.bax_id && !used.has(s.id)) { const k = key(s.bookmaker_id, s.placed_at, s.event, s.stake); pool.set(k, [...(pool.get(k) ?? []), s]); }
    for (const sameMinute of [true, false]) for (const { draft } of drafts) {
      if (found.has(draft)) continue;
      claim(draft, pool.get(key(draft.bookmakerId, draft.placedAt, draft.event, draft.stake))?.find((s) => !used.has(s.id) && !(s.external_id && draft.externalId) && Math.abs(s.odds - draft.odds) <= 60
        && (!sameMinute || Math.floor(s.placed_at / 60_000) === Math.floor(draft.placedAt / 60_000)))?.id);
    }

    for (const { row, draft } of drafts) {
      const ticketKey = draft.externalId ? `${draft.bookmakerId}|${draft.externalId}` : null;
      const id = found.get(draft) ?? (ticketKey ? byTicket.get(ticketKey) : undefined);
      if (id === undefined) {
        const newId = saveBet(user.id, draft);
        if (ticketKey) byTicket.set(ticketKey, newId);
        report.added++;
        continue;
      }
      const bet = getBet(user.id, id);
      if (bet.baxId && bet.baxId !== draft.baxId) { report.review.push({ ticket: draft.externalId ?? String(row.id), label: row.label, reason: "This ticket is in Bet-Analytix twice; only the first copy is kept here" }); continue; }
      if (!bet.baxId) {
        run("UPDATE bets SET bax_id = ?, external_id = COALESCE(external_id, ?) WHERE id = ?", draft.baxId!, draft.externalId ?? null, id); report.linked++;
        if (ticketKey) byTicket.set(ticketKey, id);
        bet.baxId = draft.baxId!; bet.externalId ??= draft.externalId ?? null; // saved again below when it settles
      }
      if (bet.status === "pending" && draft.status !== "pending") {
        saveBet(user.id, { ...bet, status: draft.status, cashout: draft.cashout, bonus: draft.bonus, payoutOverride: draft.payoutOverride, legs: draft.legs.length === bet.legs.length ? draft.legs : bet.legs }, id);
        report.settled++;
      } else report.unchanged++;
    }
    return report;
  });
}
function splitBaxComment(r: BaxRow) {
  const text = [r.comment, r.note].filter(Boolean).join(" ");
  const ids = new Set([...text.matchAll(/\bID(?:\s*[:#]\s*|\s+)([A-Za-z0-9_-]+)/gi)].map((m) => m[1]));
  return { ticket: ids.size === 1 ? [...ids][0] : null, selection: (r.comment ?? r.note ?? "").replace(/\s*\|?\s*\bID(?:\s*[:#]\s*|\s+)[A-Za-z0-9_-]+/gi, "").trim() || null };
}
