"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { filterToParams } from "@/lib/filters";
import { addDays, mondayOf } from "@/lib/engine/time";
import type { Overview } from "@/lib/server/analytics";
import { useFilter } from "./filters";
import { compact, count, tone, useFormat } from "./format";
import { Select } from "./menus";
import { Reveal, Title } from "./motion";
import { Button, cx } from "./ui";

type Day = Overview["day"][number];
const utc = (date: string, o: Intl.DateTimeFormatOptions) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
const monthName = (m: string) => utc(m + "-01", { month: "long", year: "numeric" });
const signed = (minor: number) => `${minor > 0 ? "+" : ""}${compact(minor)}`;
/** Short enough for a phone: 1,140 becomes 1.1k. */
const tiny = (minor: number) => (Math.abs(minor) >= 100_000 ? `${minor > 0 ? "+" : "\u2212"}${(Math.abs(minor) / 100_000).toFixed(Math.abs(minor) >= 1_000_000 ? 0 : 1)}k` : signed(minor));

/** Money in the wide lettering of the big figures, with a quieter currency so that the number leads. */
const Sum = ({ value, unit, className, style }: { value: string; unit: string; className?: string; style?: CSSProperties }) => <span className={cx("disp inline-block whitespace-nowrap", className)} style={style}>{value}<span className="ml-[0.28em] text-[0.62em] tracking-normal opacity-90">{unit}</span></span>;

/** One month at a time, with what each day and each week made. */
export function Calendar({ days }: { days: Day[] }) {
  const f = useFormat(), { filter } = useFilter(), byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const months = useMemo(() => { const out: string[] = [], end = days.at(-1)?.date.slice(0, 7); if (end) for (let m = days[0].date.slice(0, 7); m <= end; m = addDays(m + "-01", 32).slice(0, 7)) out.push(m); return out; }, [days]);
  const [chosen, setMonth] = useState<string | null>(null), month = chosen ?? months.at(-1);
  // One very big day would wash out the rest, so the shading tops out at the 95th percentile.
  const max = useMemo(() => { const v = days.map((d) => Math.abs(d.profit)).sort((a, b) => a - b); return Math.max(1, v[Math.floor(v.length * 0.95)] ?? 1); }, [days]);
  if (!month) return null;
  const first = month + "-01", next = addDays(first, 32).slice(0, 7) + "-01", weeks: string[][] = [], today = f.input(Date.now()).slice(0, 10), at = months.indexOf(month);
  for (let d = mondayOf(first); d < next; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  const mine = days.filter((d) => d.date.startsWith(month)), sum = (list: (Day | undefined)[]) => list.reduce((s, d) => s + (d?.profit ?? 0), 0), total = sum(mine);
  const best = mine.reduce<Day | null>((a, d) => (d.profit > (a?.profit ?? 0) ? d : a), null), worst = mine.reduce<Day | null>((a, d) => (d.profit < (a?.profit ?? 0) ? d : a), null);
  const link = (from: string, to = from) => `/bets?${filterToParams({ ...filter, range: "custom", from, to })}`, short = (date: string) => utc(date, { weekday: "short", day: "numeric" });
  const facts: [string, string, string?, string?][] = [["Days up", count(mine.filter((d) => d.profit > 0).length)], ["Days down", count(mine.filter((d) => d.profit < 0).length)],
    ["Best day", best ? f.whole(best.profit, true) : "–", best ? short(best.date) : undefined, "text-pos"], ["Worst day", worst ? f.whole(worst.profit, true) : "–", worst ? short(worst.date) : undefined, "text-neg"]];
  return <section className="gutter bg-bg py-[clamp(56px,7.6vw,116px)]">
    <header className="mb-[clamp(28px,4vw,56px)]"><Title text="Day by day" className="text-band" /></header>
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-12 gap-y-7">
      <div><div className="flex items-center gap-1"><Select look="plain" aria-label="Month" className="!h-11 text-lg !text-ink" value={month} options={[...months].reverse().map((m) => [m, monthName(m)])} onChange={setMonth} />
        {months.length > 1 && <div className="ml-4 flex gap-1.5"><Button aria-label="Earlier month" className="!w-11 !px-0" disabled={at <= 0} onClick={() => setMonth(months[at - 1])}><ChevronLeft size={18} /></Button><Button aria-label="Later month" className="!w-11 !px-0" disabled={at >= months.length - 1} onClick={() => setMonth(months[at + 1])}><ChevronRight size={18} /></Button></div>}</div>
        <p className={cx("disp mt-3 text-[clamp(38px,5vw,84px)] whitespace-nowrap", tone(total))}>{f.whole(total, true)}</p></div>
      <dl className="grid grid-cols-2 gap-x-10 gap-y-5 sm:grid-cols-4">{facts.map(([k, v, note, color]) => <div key={k}><dt className="text-sm text-dim">{k}</dt><dd className={cx("disp mt-2.5 text-xl whitespace-nowrap", v !== "–" && color)}>{v}</dd>{note && <dd className="mt-1.5 text-[13px] text-faint">{note}</dd>}</div>)}</dl>
    </div>
    <Reveal key={month} kind="wipe">
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5 lg:grid-cols-8">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="pb-2 text-[13px] text-dim sm:text-sm">{d}</span>)}<span className="pb-2 pl-4 text-sm text-dim max-lg:hidden">Week</span>
        {weeks.map((week) => { const inside = week.filter((d) => d.startsWith(month)), played = inside.map((d) => byDate.get(d)).filter((d) => d), made = sum(played); return <div key={week[0]} className="contents">
          {week.map((date) => { const d = byDate.get(date), n = <span className={cx("text-xs leading-5 font-medium [font-stretch:115%] sm:text-sm", date === today ? "bg-ink px-1.5 font-semibold text-bg" : d ? "text-ink" : "text-faint")}>{+date.slice(8)}</span>, box = "flex h-14 min-w-0 flex-col justify-between p-1.5 sm:h-[clamp(88px,8.6vw,132px)] sm:p-2.5 lg:p-3";
            if (!date.startsWith(month)) return <span key={date} />;
            if (!d) return <span key={date} className={cx(box, "items-start border border-line/60")}>{n}</span>;
            const color = d.profit > 0 ? "#0ea05a" : d.profit < 0 ? "#d8261a" : "var(--faint)";
            return <Link key={date} href={link(date)} prefetch={false} aria-label={`${f.day(date)}: ${f.money(d.profit, true)}, ${d.bets} ${d.bets === 1 ? "bet" : "bets"}`} className={cx(box, "group/day outline-offset-2 hover:outline-2 hover:outline-ink")}
              style={{ background: `color-mix(in srgb, ${color} ${Math.round(11 + 25 * Math.sqrt(Math.min(1, Math.abs(d.profit) / max)))}%, var(--bg))`, boxShadow: `inset 0 3px 0 ${color}` }}>
              <span className="flex items-baseline justify-between gap-2">{n}<span className="truncate text-[13px] text-dim max-md:hidden">{count(d.bets)} {d.bets === 1 ? "bet" : "bets"}</span></span>
              <span className="leading-none" style={{ color: `color-mix(in srgb, ${d.profit > 0 ? "var(--pos)" : d.profit < 0 ? "var(--neg)" : "var(--ink)"} 74%, var(--ink))` }}><span className="text-[11px] font-semibold tracking-tight whitespace-nowrap sm:hidden">{tiny(d.profit)}</span><Sum value={signed(d.profit)} unit={f.unit} className="text-[12px] max-sm:hidden md:text-[15px] lg:hidden" /><Sum value={f.round(d.profit, true)} unit={f.unit} className="text-[clamp(16px,1.62vw,28px)] max-lg:hidden" /></span></Link>; })}
          {played.length ? <Link href={link(inside[0], inside.at(-1))} prefetch={false} aria-label={`Week of ${f.day(inside[0])}: ${f.money(made, true)}`} className="flex flex-col justify-end border-b border-line pb-3 pl-4 hover:border-ink max-lg:hidden"><span className="text-[13px] text-dim">{count(played.reduce((s, d) => s + d!.bets, 0))} bets</span><Sum value={f.round(made, true)} unit={f.unit} className={cx("mt-2 text-[clamp(16px,1.62vw,28px)]", tone(made))} /></Link> : <span className="border-b border-line max-lg:hidden" />}
        </div>; })}
      </div></Reveal>
    <p className="mt-5 text-sm text-dim"><span className="sm:hidden">Amounts in {f.unit}. </span>Pick a day<span className="max-lg:hidden"> or a week</span> to see its bets.</p>
  </section>;
}
