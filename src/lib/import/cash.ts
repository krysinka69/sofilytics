/** Reads a list of bank transactions, such as an export from Actual Budget: date, payee, amount and notes, in any order and among other columns. */
import { parseDecimal, toMinor } from "../engine/money";
import type { CsvRow } from "./csv";
import { parseDate, type RowError } from "./map";

/** As the bank sees it: a deposit at a bookmaker is negative, a withdrawal positive. */
export interface CashRow { line: number; at: number; payee: string; amount: number; note: string | null }
/** Costs are money spent beside the bets. They never count in betting profit or ROI. */
export const COSTS = { subscription: "Subscription", casino: "Casino", other: "Other cost" } as const;
export type CostLabel = keyof typeof COSTS;
/** What a payee stands for: "skip", "new" (a bookmaker to add), "book:<id>" or "cost:<label>". */
export type PayeeChoice = string;

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const COLUMNS = { date: ["date", "datum"], payee: ["payee", "bookmaker", "prijemce", "obchodnik"], amount: ["amount", "castka"], notes: ["notes", "note", "poznamka", "poznamky"] };

/** "6,000" and "6.000" are six thousand: money never has three decimals. */
export function parseMoney(s: string) {
  const t = s.replace(/[\s\u00a0\u202f]/g, "").replace(/−/g, "-");
  return parseDecimal(/^[+-]?\d{1,3}([.,])\d{3}(?:\1\d{3})*(?!\d)/.test(t) && !/[.,]\d{1,2}(?!\d)/.test(t) ? t.replace(/[.,]/g, "") : t);
}

export function readCash(rows: CsvRow[], timezone: string): { rows: CashRow[]; errors: RowError[]; missing: string[] } {
  const header = (rows[0]?.cells ?? []).map(plain), column = (names: string[]) => header.findIndex((h) => names.includes(h));
  const at = { date: column(COLUMNS.date), payee: column(COLUMNS.payee), amount: column(COLUMNS.amount), notes: column(COLUMNS.notes) };
  const missing = (["date", "payee", "amount"] as const).filter((k) => at[k] < 0), out: CashRow[] = [], errors: RowError[] = [];
  if (missing.length) return { rows: out, errors, missing };
  for (const { line, cells } of rows.slice(1)) {
    const cell = (i: number) => (cells[i] ?? "").trim(), when = parseDate(cell(at.date), "", timezone, "dmy"), amount = parseMoney(cell(at.amount)), payee = cell(at.payee);
    if (amount?.isZero()) continue; // Actual writes a split transaction once as a whole with 0, then its parts
    const message = when === null ? "The date can't be read" : !amount ? "The amount can't be read" : null;
    if (message) errors.push({ line, message, raw: cells.join(", ") });
    else out.push({ line, at: when!, payee: payee || "No payee", amount: toMinor(amount!), note: cell(at.notes) || null });
  }
  return { rows: out, errors, missing };
}

const key = (s: string) => plain(s).replace(/[^a-z0-9]/g, "");
/** Real bookmakers that are not in the list a new account starts with. */
const ALSO_BOOKMAKERS = ["synottip"];
/** "iFortuna.cz" is Fortuna and "Merkur" is MerkurXTip. Anything not recognised is left out until the user says what it is. */
export function guessPayee(payee: string, bookmakers: { id: number; name: string }[]): PayeeChoice {
  const p = key(payee), book = p.length < 4 ? undefined : bookmakers.find((b) => { const n = key(b.name); return n.length > 3 && (p.includes(n) || n.startsWith(p)); });
  if (book) return `book:${book.id}`;
  if (ALSO_BOOKMAKERS.includes(p)) return "new";
  return /tipster|predplatne|subscription/.test(p) ? "cost:subscription" : /casino|kasino/.test(p) ? "cost:casino" : "skip";
}
