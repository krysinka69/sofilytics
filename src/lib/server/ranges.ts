import { addDays, dayStart, localParts } from "../engine/time";
import type { Filter } from "../filters";

export interface Bounds { from: number | null; to: number | null; fromDate: string | null; toDate: string | null }
/** [from, to) in ms, whole local days. */
export function rangeBounds(f: Pick<Filter, "range" | "from" | "to">, tz: string, now = Date.now()): Bounds {
  const today = localParts(now, tz).date;
  let from: string | null = null, last: string | null = null;
  switch (f.range) {
    case "today": from = last = today; break;
    case "7d": from = addDays(today, -6); last = today; break;
    case "30d": from = addDays(today, -29); last = today; break;
    case "90d": from = addDays(today, -89); last = today; break;
    case "365d": from = addDays(today, -364); last = today; break;
    case "month": from = today.slice(0, 8) + "01"; last = today; break;
    case "last-month": last = addDays(today.slice(0, 8) + "01", -1); from = last.slice(0, 8) + "01"; break;
    case "year": from = today.slice(0, 5) + "01-01"; last = today; break;
    case "all": break;
    default: from = f.from ?? null; last = f.to ?? null;
  }
  return { fromDate: from, toDate: last, from: from ? dayStart(from, tz) : null, to: last ? dayStart(addDays(last, 1), tz) : null };
}
/** The equally long period that ends the day before this one starts. */
export function previousBounds(b: Bounds, tz: string, now = Date.now()): Bounds | null {
  if (!b.fromDate) return null;
  const end = b.toDate ?? localParts(now, tz).date;
  const days = Math.round((Date.parse(end) - Date.parse(b.fromDate)) / 86_400_000) + 1;
  if (days < 1) return null;
  const fromDate = addDays(b.fromDate, -days), toDate = addDays(b.fromDate, -1);
  return { fromDate, toDate, from: dayStart(fromDate, tz), to: b.from };
}
