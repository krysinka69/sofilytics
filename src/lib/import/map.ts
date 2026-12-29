/** Turns spreadsheet rows into bets. Every row ends up as a bet or as an error naming its line. */
import { parseDecimal, toMinor, toOddsInt, Decimal } from "../engine/money";
import { americanToDecimal, fractionToDecimal } from "../engine/calculators";
import { combinedOdds, settle, type BetType, type LegStatus, type Status } from "../engine/settle";
import { zonedToMs } from "../engine/time";
import type { CsvRow } from "./csv";

export const FIELDS = [
  ["date", "Date and time", true], ["time", "Time (if separate)", false], ["event", "Event", true], ["odds", "Odds", true], ["stake", "Stake", true],
  ["status", "Result", false], ["profit", "Profit", false], ["payout", "Payout", false], ["cashout", "Cash-out amount", false],
  ["bookmaker", "Bookmaker", false], ["sport", "Sport", false], ["competition", "Competition", false], ["country", "Country", false],
  ["market", "Market", false], ["selection", "Selection", false], ["type", "Bet type", false], ["closing", "Closing odds", false],
  ["probability", "Estimated probability %", false], ["commission", "Commission %", false], ["bonus", "Bonus", false], ["live", "Live", false],
  ["freebet", "Free bet", false], ["tipster", "Tipster", false], ["category", "Category", false], ["tags", "Tags", false], ["notes", "Notes", false], ["ticket", "Ticket ID", false],
] as const;
export type Field = (typeof FIELDS)[number][0];
export type Mapping = Partial<Record<Field, number>>;
export type DateOrder = "dmy" | "mdy";

const NAMES: Record<Field, string[]> = {
  date: ["date", "datum", "placed", "placed at", "bet date", "date placed", "datetime", "date and time"], time: ["time", "cas", "hour"],
  event: ["event", "label", "match", "zapas", "fixture", "game", "udalost", "event name"], odds: ["odds", "kurz", "price", "odd", "decimal odds"],
  stake: ["stake", "vklad", "sazka", "amount", "stake amount", "wager"], status: ["state", "status", "result", "vysledek", "outcome", "stav"],
  profit: ["profit", "zisk", "p/l", "pl", "profit/loss", "net profit"], payout: ["payout", "return", "returns", "vyhra", "actual payout", "winnings"],
  cashout: ["cashout", "cash out", "cash-out"], bookmaker: ["bookmaker", "bookie", "sazkovka", "sazkova kancelar", "sportsbook"], sport: ["sport"],
  competition: ["competition", "league", "liga", "soutez", "tournament"], country: ["country", "zeme"], market: ["bettype", "market", "trh", "bet type"],
  selection: ["selection", "pick", "tip", "bet"], type: ["type", "typ", "ticket type"], closing: ["closing", "closing odds", "clv odds", "closing line"],
  probability: ["estimatedprobability", "estimated probability", "probability", "estimated probability %"], commission: ["commission", "commission %"], bonus: ["bonus"],
  live: ["live", "inplay", "in-play"], freebet: ["freebet", "free bet"], tipster: ["tipster", "source"], category: ["category", "strategy", "kategorie"],
  tags: ["tags", "tag", "labels"], notes: ["comment", "notes", "note", "poznamka", "comments"], ticket: ["ticket id", "ticket", "bet id", "betid", "id tiketu", "reference"],
};
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
export function guessMapping(header: string[]): Mapping {
  const h = header.map(plain), used = new Set<number>(), m: Mapping = {};
  for (const [field] of FIELDS) {
    for (const name of NAMES[field]) {
      const i = h.findIndex((x, j) => x === name && !used.has(j));
      if (i >= 0) { m[field] = i; used.add(i); break; }
    }
  }
  return m;
}
/** Bet-Analytix writes an accumulator as one row followed by its selections, which have no date or type. */
export const isBetAnalytix = (header: string[]) => {
  const h = new Set(header.map(plain));
  return ["date", "type", "sport", "label", "odds", "stake", "state", "bettype", "comment"].every((x) => h.has(x));
};

const STATUS: [Status, string[]][] = [
  ["pending", ["p", "pending", "open", "running", "ceka", "otevreny", "nevyhodnoceno", "unsettled"]], ["won", ["w", "win", "won", "vyhra", "vyhrano", "vyhral", "1"]],
  ["lost", ["l", "lose", "loss", "lost", "prohra", "prohrano", "prohral"]], ["void", ["r", "v", "void", "refund", "refunded", "push", "cancelled", "canceled", "vraceno", "storno"]],
  ["half_won", ["hw", "half won", "half win", "half_won", "half-won", "1/2 w", "polovicni vyhra"]], ["half_lost", ["hl", "half lost", "half loss", "half_lost", "half-lost", "1/2 l", "polovicni prohra"]],
  ["cashed_out", ["cash", "cashout", "cashed out", "cashed_out", "cash out", "cash-out"]],
];
export function parseStatus(s: string): Status | null {
  const v = plain(s);
  return STATUS.find(([, names]) => names.includes(v))?.[0] ?? null;
}
export function parseOdds(s: string): Decimal | null {
  const t = s.trim();
  if (t.includes("/")) return fractionToDecimal(t);
  if (/^[+-]\d{3,}$/.test(t)) return americanToDecimal(new Decimal(t));
  const d = parseDecimal(t);
  return d && d.gte(1) ? d : null;
}
export function parseDate(date: string, time: string, tz: string, order: DateOrder): number | null {
  const s = `${date.trim()} ${time.trim()}`.trim();
  const zoned = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(s);
  if (zoned) { const ms = Date.parse(s); return Number.isNaN(ms) ? null : ms; }
  let y: number, m: number, d: number, rest: string;
  let r = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T,\s]+(.*))?$/.exec(s);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; rest = r[4] ?? ""; }
  else {
    r = /^(\d{1,2})\s*([./-])\s*(\d{1,2})\s*[./-]\s*(\d{4}|\d{2})(?:[T,\s]+(.*))?$/.exec(s);
    if (!r) return null;
    y = +r[4] < 100 ? 2000 + +r[4] : +r[4];
    const dayFirst = r[2] === "." || order === "dmy";
    d = dayFirst ? +r[1] : +r[3]; m = dayFirst ? +r[3] : +r[1]; rest = r[5] ?? "";
  }
  const t = /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\.\d+)?\s*(am|pm)?$/i.exec(rest.trim());
  if (rest.trim() && !t) return null;
  let h = t ? +t[1] : 0;
  if (t?.[4]) h = (h % 12) + (t[4].toLowerCase() === "pm" ? 12 : 0);
  const min = t ? +t[2] : 0;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > days || h > 23 || min > 59) return null;
  return zonedToMs(y, m, d, h, min, tz, t?.[3] ? +t[3] : 0);
}
export const parseBool = (s: string) => ["yes", "y", "true", "1", "ano", "x", "live"].includes(plain(s));

export interface ParsedLeg { sport: string | null; competition: string | null; event: string; market: string | null; selection: string | null; odds: number; status: LegStatus }
export interface ParsedBet {
  line: number; placedAt: number; type: BetType; side: "back" | "lay"; status: Status; event: string; bookmaker: string | null;
  sport: string | null; country: string | null; competition: string | null; market: string | null; selection: string | null;
  odds: number; stake: number; freebet: boolean; live: boolean; commission: string | null; bonus: number | null; cashout: number | null; payoutOverride: number | null;
  closingOdds: number | null; probability: string | null; tipster: string | null; category: string | null; notes: string | null; tags: string[];
  legs: ParsedLeg[]; externalId: string | null;
}
export interface RowError { line: number; message: string; raw: string }

/** "HC: KH Torun -4.5 | ID 10000000001" holds the pick and the ticket number. */
export function splitComment(comment: string): { selection: string | null; ticket: string | null } {
  const ids = [...comment.matchAll(/\bID(?:\s*[:#]\s*|\s+)([A-Za-z0-9_-]+)/gi)];
  const selection = comment.replace(/\s*\|?\s*\bID(?:\s*[:#]\s*|\s+)[A-Za-z0-9_-]+/gi, "").trim();
  return { selection: selection || null, ticket: new Set(ids.map((i) => i[1])).size === 1 ? ids[0][1] : null };
}

export function mapRows(rows: CsvRow[], mapping: Mapping, o: { timezone: string; dateOrder: DateOrder; betAnalytix: boolean; now?: number }): { bets: ParsedBet[]; errors: RowError[] } {
  const bets: ParsedBet[] = [], errors: RowError[] = [];
  let parent: ParsedBet | null = null, parentFailed = false;
  const closeParent = () => {
    if (parent && parent.type !== "single" && parent.legs.length < 2) {
      errors.push({ line: parent.line, message: "Accumulator has fewer than two selections", raw: parent.event });
      bets.splice(bets.indexOf(parent), 1);
    }
    parent = null;
  };
  for (const row of rows) {
    const cell = (f: Field) => (mapping[f] === undefined ? "" : (row.cells[mapping[f]!] ?? "").trim());
    const raw = row.cells.join(" ; ").slice(0, 300);
    const problems: string[] = [];
    const number = (f: Field, label: string, min = 0) => {
      const s = cell(f);
      if (!s) return null;
      const d = parseDecimal(s);
      if (!d || d.lt(min)) { problems.push(`${label} "${s}" is not a valid amount`); return null; }
      return d;
    };
    const odds = parseOdds(cell("odds"));
    const statusText = cell("status");
    let status = statusText ? parseStatus(statusText) : null;
    if (statusText && !status) problems.push(`Result "${statusText}" is not recognised`);

    if (o.betAnalytix && !cell("date") && !cell("type")) {
      if (!parent) { errors.push({ line: row.line, message: parentFailed ? "Its accumulator could not be read" : "Selection without an accumulator above it", raw }); continue; }
      if (!odds) problems.push(`Selection odds "${cell("odds")}" are not valid`);
      if (!cell("event")) problems.push("Selection has no event");
      if (status === "cashed_out") problems.push("A selection cannot be cashed out");
      if (problems.length) {
        errors.push({ line: row.line, message: `${problems.join("; ")}. Its accumulator was left out.`, raw });
        bets.splice(bets.indexOf(parent), 1); parent = null; parentFailed = true;
        continue;
      }
      const p: ParsedBet = parent;
      p.legs.push({ sport: cell("sport") || null, competition: cell("competition") || null, event: cell("event"), market: cell("market") || null,
        selection: cell("notes") || null, odds: toOddsInt(odds!), status: (status ?? "pending") as LegStatus });
      continue;
    }
    closeParent(); parentFailed = false;

    const placedAt = parseDate(cell("date"), cell("time"), o.timezone, o.dateOrder);
    if (placedAt === null) problems.push(cell("date") ? `Date "${cell("date")} ${cell("time")}" is not recognised`.replace(' "', ' "') : "No date");
    if (!odds) problems.push(cell("odds") ? `Odds "${cell("odds")}" are not valid` : "No odds");
    const stake = number("stake", "Stake");
    if (!stake && !cell("stake")) problems.push("No stake");
    const typeText = plain(cell("type"));
    const isCombo = /comb|acca|accum|parlay|ako|multi/.test(typeText), isSystem = /syst/.test(typeText), side = /\blay\b/.test(typeText) ? "lay" as const : "back" as const;
    if (isSystem) problems.push("System bets cannot be imported from a file; add it in the bet form");
    const profitText = cell("profit"), profit = profitText ? parseDecimal(profitText) : null;
    if (profitText && !profit) problems.push(`Profit "${profitText}" is not a number`);
    const payout = number("payout", "Payout"), cashout = number("cashout", "Cash-out");
    const closing = cell("closing"), closingOdds = closing ? parseOdds(closing) : null;
    if (closing && !closingOdds) problems.push(`Closing odds "${closing}" are not valid`);
    const probability = number("probability", "Probability"), commission = number("commission", "Commission"), bonus = number("bonus", "Bonus");
    if (probability && (probability.lte(0) || probability.gt(100))) problems.push("Probability must be between 0 and 100");
    if (commission?.gt(100)) problems.push("Commission must be at most 100");
    if (status === null && !statusText && profit) status = profit.gt(0) ? "won" : profit.lt(0) ? "lost" : "void";
    if (status === "cashed_out" && !cashout && !payout && !profit) problems.push("Cashed out, but no cash-out amount");
    const event = cell("event") || cell("selection");
    if (!event) problems.push("No event");
    if (problems.length) { errors.push({ line: row.line, message: problems.join("; "), raw }); parentFailed = isCombo && o.betAnalytix; continue; }

    const comment = o.betAnalytix ? splitComment(cell("notes")) : { selection: cell("selection") || null, ticket: null };
    const bet: ParsedBet = {
      line: row.line, placedAt: placedAt!, type: isCombo && o.betAnalytix ? "accumulator" : "single", side, status: status ?? "pending", event, bookmaker: cell("bookmaker") || null,
      sport: cell("sport") || null, country: cell("country") || null, competition: cell("competition") || null, market: cell("market") || null, selection: comment.selection,
      odds: toOddsInt(odds!), stake: toMinor(stake!), freebet: parseBool(cell("freebet")), live: parseBool(cell("live")), commission: commission?.gt(0) ? commission.toString() : null,
      bonus: bonus?.gt(0) ? toMinor(bonus) : null, cashout: cashout ? toMinor(cashout) : null, payoutOverride: null, closingOdds: closingOdds ? toOddsInt(closingOdds) : null,
      probability: probability?.toString() ?? null, tipster: cell("tipster") || null, category: cell("category") || null,
      notes: o.betAnalytix ? null : cell("notes") || null, tags: cell("tags").split(/[,|]/).map((t) => t.trim()).filter(Boolean), legs: [], externalId: cell("ticket") || comment.ticket,
    };
    if (isCombo && !o.betAnalytix) bet.tags.push("Accumulator"); // one row carries no selections, so it is kept as one priced bet
    if (bet.status !== "pending") {
      // A payout or profit in the file is what really happened; keep it when it disagrees with the odds.
      const r = settle(bet);
      const actual = payout ? toMinor(payout) : profit ? r.risk + toMinor(profit) : null;
      if (bet.status === "cashed_out") bet.cashout ??= actual;
      else if (actual !== null && actual >= 0 && actual !== r.payout) bet.payoutOverride = actual;
    }
    bets.push(bet);
    if (bet.type === "accumulator") parent = bet;
  }
  closeParent();
  for (const b of bets) if (b.type === "accumulator" && Math.abs(combinedOdds("accumulator", b.legs) - b.odds) > b.odds * 0.02) b.tags.push("Odds differ from selections");
  return { bets, errors };
}
