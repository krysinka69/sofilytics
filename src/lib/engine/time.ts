/** Calendar facts about an instant in the user's timezone, fast enough for tens of thousands of bets. */
export interface LocalParts { date: string; month: string; week: string; hour: number; weekday: number }

const offsets = new Map<string, Map<number, number>>();
const formatters = new Map<string, Intl.DateTimeFormat>();

function wallClock(ms: number, tz: string): number {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    formatters.set(tz, f);
  }
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(ms)) if (part.type !== "literal") p[part.type] = Number(part.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** Offset from UTC in ms. Cached per quarter hour, the finest step at which any zone changes. */
export function tzOffset(ms: number, tz: string): number {
  const slot = Math.floor(ms / 900_000);
  let cache = offsets.get(tz);
  if (!cache) offsets.set(tz, (cache = new Map()));
  let off = cache.get(slot);
  if (off === undefined) {
    off = wallClock(slot * 900_000, tz) - slot * 900_000;
    if (cache.size > 200_000) cache.clear();
    cache.set(slot, off);
  }
  return off;
}

/** ms for a wall-clock time in a zone. A time skipped by DST moves forward; a repeated one is the first. */
export function zonedToMs(y: number, m: number, d: number, h: number, min: number, tz: string, s = 0): number {
  const wall = Date.UTC(y, m - 1, d, h, min, s);
  const before = wall - tzOffset(wall - 86_400_000, tz);
  if (before + tzOffset(before, tz) === wall) return before;
  const after = wall - tzOffset(wall + 86_400_000, tz);
  return after + tzOffset(after, tz) === wall ? after : before;
}

const iso = (ms: number) => new Date(ms).toISOString();

export function mondayOf(date: string): string {
  const ms = Date.parse(date + "T00:00:00Z");
  return iso(ms - ((new Date(ms).getUTCDay() + 6) % 7) * 86_400_000).slice(0, 10);
}
export function addDays(date: string, days: number): string {
  return iso(Date.parse(date + "T00:00:00Z") + days * 86_400_000).slice(0, 10);
}
/** Weekday 0 is Monday. */
export function localParts(ms: number, tz: string): LocalParts {
  const local = new Date(ms + tzOffset(ms, tz));
  const date = local.toISOString().slice(0, 10);
  return { date, month: date.slice(0, 7), week: mondayOf(date), hour: local.getUTCHours(), weekday: (local.getUTCDay() + 6) % 7 };
}
/** Start of a local calendar day as ms. */
export function dayStart(date: string, tz: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return zonedToMs(y, m, d, 0, 0, tz);
}
