import { z } from "zod";

export const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN", "HUF", "CHF"] as const;
export const DATE_FORMATS = ["d.m.yyyy", "dd/mm/yyyy", "yyyy-mm-dd", "mm/dd/yyyy"] as const;
export const COLUMNS = [
  ["placed_at", "Date"], ["sport", "Sport"], ["competition", "Competition"], ["event", "Event"], ["market", "Market"],
  ["selection", "Selection"], ["bookmaker", "Bookmaker"], ["bankroll", "Bankroll"], ["type", "Type"], ["odds", "Odds"],
  ["stake", "Stake"], ["status", "Result"], ["payout", "Payout"], ["profit", "Profit"], ["closing_odds", "Closing"],
  ["clv", "CLV"], ["ev", "EV"], ["potential_payout", "Potential"], ["tipster", "Tipster"], ["category", "Category"],
  ["country", "Country"], ["live", "Live"], ["tags", "Tags"], ["notes", "Notes"], ["id", "ID"],
] as const;
export type ColumnKey = (typeof COLUMNS)[number][0];
const PRICE = new Set<ColumnKey>(["closing_odds", "clv", "ev"]);
/** The columns on offer. Those about the price stay out of the way until some bet has closing odds or a probability. */
export const columnsFor = (priced: boolean) => COLUMNS.filter(([k]) => priced || !PRICE.has(k));
const columnKeys = COLUMNS.map((c) => c[0]) as [ColumnKey, ...ColumnKey[]];
const names = z.array(z.string().trim().min(1).max(80)).max(500);

export const settingsSchema = z.object({
  currency: z.enum(CURRENCIES).default("CZK"),
  timezone: z.string().refine((tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } }, "Unknown timezone").default("Europe/Prague"),
  dateFormat: z.enum(DATE_FORMATS).default("d.m.yyyy"),
  oddsFormat: z.enum(["decimal", "fractional", "american"]).default("decimal"),
  theme: z.enum(["dark", "light"]).default("dark"),
  /** The return on turnover to aim for, in percent; null for no goal. */
  roiGoal: z.number().min(0.1).max(100).nullable().default(10),
  defaultBookmakerId: z.number().int().nullable().default(null),
  defaultBankrollId: z.number().int().nullable().default(null),
  columns: z.array(z.enum(columnKeys)).min(1).default(["placed_at", "event", "bookmaker", "odds", "stake", "status", "profit", "clv"]),
  pageSize: z.union([z.literal(25), z.literal(50), z.literal(100), z.literal(200)]).default(50),
  /** CZK for one unit of each currency; CZK itself is always 1 */
  fxRates: z.record(z.string(), z.string().regex(/^\d+(\.\d+)?$/)).default({}),
  fxUpdated: z.string().nullable().default(null),
  sports: names.default(["Football", "Tennis", "Basketball", "Ice hockey", "Handball", "Volleyball", "Badminton", "Basketball 3x3",
    "Rugby", "US Football", "Baseball", "Floorball", "Futsal", "MMA", "eSport", "Formula 1", "Dart", "Water Polo"]),
  competitions: names.default([]),
  categories: names.default([]),
  tipsters: names.default([]),
});
export type Settings = z.infer<typeof settingsSchema>;
