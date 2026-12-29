import { z } from "zod";
import { BET_TYPES, STATUSES } from "./engine/settle";

export const RANGES = [
  ["all", "All time"], ["today", "Today"], ["7d", "Last 7 days"], ["30d", "Last 30 days"], ["90d", "Last 90 days"],
  ["month", "This month"], ["last-month", "Last month"], ["year", "This year"], ["365d", "Last 365 days"], ["custom", "Custom range"],
] as const;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), "Invalid date");
const texts = z.array(z.string().max(200)).max(200);
const ids = z.array(z.coerce.number().int()).max(200);
const num = z.coerce.number().finite().min(0);

export const filterSchema = z.object({
  range: z.enum(RANGES.map((r) => r[0]) as [string, ...string[]]).optional(),
  from: date.optional(), to: date.optional(),
  bankroll: ids.optional(), bookmaker: ids.optional(),
  sport: texts.optional(), competition: texts.optional(), country: texts.optional(), market: texts.optional(),
  tipster: texts.optional(), category: texts.optional(), tag: texts.optional(),
  type: z.array(z.enum(BET_TYPES)).optional(), status: z.array(z.enum(STATUSES)).optional(),
  side: z.enum(["back", "lay"]).optional(), live: z.enum(["0", "1"]).optional(), freebet: z.enum(["0", "1"]).optional(),
  hasClosing: z.enum(["0", "1"]).optional(), line: z.enum(["over", "under"]).optional(),
  oddsMin: num.optional(), oddsMax: num.optional(), stakeMin: num.optional(), stakeMax: num.optional(),
  q: z.string().trim().max(200).optional(),
});
export type Filter = z.infer<typeof filterSchema>;
export const LIST_KEYS = ["bankroll", "bookmaker", "sport", "competition", "country", "market", "tipster", "category", "tag", "type", "status"] as const;

export function filterFromParams(p: URLSearchParams): Filter {
  const raw: Record<string, unknown> = {};
  for (const key of Object.keys(filterSchema.shape)) {
    const values = p.getAll(key);
    if (!values.length) continue;
    if ((LIST_KEYS as readonly string[]).includes(key)) raw[key] = values;
    else if (values[0] !== "") raw[key] = values[0];
  }
  return filterSchema.parse(raw);
}
export function filterToParams(f: Partial<Filter>): URLSearchParams {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (Array.isArray(v)) v.forEach((x) => p.append(k, String(x)));
    else if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  }
  return p;
}

/**
 * A market or competition is picked together with its sport ("Football|Draw No Bet"), because handball has a Draw No Bet too.
 * A name starting with @ stands for a group of leagues. Without a sport, as in older saved filters, it means any sport.
 */
export const token = (sport: string | null, name: string) => `${sport ?? ""}|${name}`;
export function readToken(t: string): { sport: string | null; name: string } {
  const at = t.indexOf("|");
  return at < 0 ? { sport: null, name: t } : { sport: t.slice(0, at), name: t.slice(at + 1) };
}
/** Choosing sports drops the markets and leagues of all others, which could no longer match anything. */
export function withSports(f: Partial<Filter>, sport: string[]): Partial<Filter> {
  const stays = (list?: string[]) => list?.filter((t) => { const s = readToken(t).sport; return s === null || !sport.length || sport.includes(s); });
  return { sport, market: stays(f.market), competition: stays(f.competition) };
}
