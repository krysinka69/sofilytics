"use client";
import { ArrowDown } from "lucide-react";
import { useMemo, useRef } from "react";
import type { Overview } from "@/lib/server/analytics";
import type { Trail as Scene } from "./trail-scene";
import { useOptions } from "./api";
import { FilterBar } from "./filters";
import { count, percent, plain, tone, useFormat } from "./format";
import { CountUp, useProgress, useStill } from "./motion";
import { DemoNote } from "./shell";
import { Trail } from "./trail";
import { cx } from "./ui";

const START = 0.1, LENGTH = 0.78; // the part of the scroll that moves along the line, as in rideAt()
interface Stop { t: number; title: string; value: number; date: string; note: string }

const NONE: Stop[] = [];
/** The moments worth slowing down for. When two fall close together the earlier in this list wins. */
function stops(days: Overview["day"]): Stop[] {
  if (days.length < 2) return [];
  const n = days.length - 1, best = days.reduce((a, d, i) => (d.profit > days[a].profit ? i : a), 0), worst = days.reduce((a, d, i) => (d.profit < days[a].profit ? i : a), 0);
  const high = days.reduce((a, d, i) => (d.cumulative > days[a].cumulative ? i : a), 0), low = days.reduce((a, d, i) => (d.cumulative < days[a].cumulative ? i : a), 0), out: Stop[] = [];
  const add = (i: number, title: string, value: number, note = `${count(days[i].bets)} ${days[i].bets === 1 ? "bet" : "bets"} that day`) => { const t = i / n; if (t > 0.03 && t < 0.985 && out.every((s) => Math.abs(s.t - t) > 0.07)) out.push({ t, title, value, date: days[i].date, note }); };
  if (days[best].profit > 0) add(best, "Your best day", days[best].profit);
  if (days[worst].profit < 0) add(worst, "Your worst day", days[worst].profit);
  if (days[high].cumulative > 0) add(high, "The highest point", days[high].cumulative, "total profit at the time");
  if (days[low].cumulative < 0) add(low, "The lowest point", days[low].cumulative, "total profit at the time");
  return out.sort((a, b) => a.t - b.t);
}

export function Ride({ data: d }: { data: Overview }) {
  const f = useFormat(), still = useStill(), options = useOptions(), m = d.metrics, days = d.day, rides = days.length >= 14 && !still;
  const values = useMemo(() => [0, ...days.map((x) => x.cumulative)], [days]), found = useMemo(() => stops(days), [days]), marks = rides ? found : NONE, at = useMemo(() => marks.map((s) => s.t), [marks]);
  const scene = useRef<Scene | null>(null), hero = useRef<HTMLDivElement>(null), hud = useRef<HTMLDivElement>(null), end = useRef<HTMLDivElement>(null), total = useRef<HTMLParagraphElement>(null), date = useRef<HTMLParagraphElement>(null), bar = useRef<HTMLElement>(null), captions = useRef<(HTMLDivElement | null)[]>([]);
  const show = (el: HTMLElement | null, o: number, y = 0) => { if (!el) return; const v = Math.min(1, Math.max(0, o)); el.style.opacity = String(v); el.style.visibility = v < 0.02 ? "hidden" : "visible"; el.style.translate = `0 ${y}px`; };
  const section = useProgress((p) => {
    if (!rides) return;
    if (scene.current) scene.current.ride = p;
    show(hero.current, 1 - p / 0.055, -p * 900);
    show(hud.current, Math.min((p - 0.09) / 0.04, (0.9 - p) / 0.03));
    show(end.current, (p - 0.94) / 0.04, (1 - p) * 300);
    const t = Math.min(1, Math.max(0, (p - START) / LENGTH)), day = days[Math.round(t * (days.length - 1))];
    if (total.current) { total.current.textContent = f.whole(day.cumulative, true); total.current.className = cx("disp text-[clamp(28px,4vw,60px)]", tone(day.cumulative)); }
    if (date.current) date.current.textContent = f.day(day.date);
    if (bar.current) bar.current.style.scale = `${t} 1`;
    marks.forEach((s, i) => { const until = Math.min((marks[i + 1]?.t ?? 2) - 0.03, s.t + 0.1), o = Math.min((t - s.t + 0.035) / 0.02, (until - t) / 0.02); show(captions.current[i], o, (1 - Math.min(1, Math.max(0, o))) * 24); });
  });
  const change = d.previous?.metrics.settled ? m.netProfit - d.previous.metrics.netProfit : null;
  const figures: [string, string, string?][] = [["ROI", percent(m.yield, true, 2), tone(m.yield)], ["Win rate", percent(m.winRate)], ["Settled bets", count(m.settled)], ["Average odds", plain(m.avgOdds)], ["Bankroll now", f.whole(d.balance.current)], ["Open bets", m.pending ? `${count(m.pending)} for ${f.whole(m.pendingStake)}` : "None"]];
  return <section ref={section} data-theme="dark" aria-label="Net profit" className="relative -mt-16 bg-[#0b0b0b]" style={{ height: rides ? "440svh" : undefined }}>
    <div className={cx("isolate overflow-hidden bg-[linear-gradient(180deg,#333,#0b0b0b_62%)]", rides ? "sticky top-0 h-svh min-h-[600px]" : "relative min-h-svh")}>
      <Trail key={rides ? "ride" : "still"} values={values} marks={at} scene={scene} className="-z-10" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-56 bg-[linear-gradient(0deg,#0b0b0b_30%,transparent)] max-sm:h-[30%] max-sm:bg-[linear-gradient(0deg,#0b0b0b_60%,transparent)]" />
      <div ref={hero} className={cx("gutter z-10 flex flex-col pt-20 pb-6", rides ? "absolute inset-0" : "min-h-svh")}>
        <div className="arrive relative z-10"><FilterBar />{options?.demo && <DemoNote className="mt-3" />}</div>
        <div data-headline className="mt-[clamp(20px,5vh,64px)]">
          <h2 className="arrive text-lg text-dim">Net profit</h2>
          <p className="disp mt-2 text-hero whitespace-nowrap" title={f.money(m.netProfit, true)}><CountUp value={m.netProfit} show={(v) => f.round(v, true)} /><span className="ml-[0.18em] text-[0.24em] tracking-normal text-dim">{f.unit}</span></p>
          <p className="arrive mt-4 max-w-xl text-base text-dim" style={{ "--wait": "200ms" } as React.CSSProperties}>{f.whole(m.turnover)} staked{days.length ? ` since ${f.day(days[0].date)}` : ""}{change !== null && d.previous && <>. <span title={`${f.day(d.previous.from!)} to ${f.day(d.previous.to!)}`}>{f.whole(change, true)} against the previous period</span></>}</p>
        </div>
        <div className="mt-auto pt-10">
          <dl className="arrive grid grid-cols-2 gap-x-6 gap-y-3 border-t border-white/25 pt-4 sm:grid-cols-3 xl:grid-cols-6" style={{ "--wait": "350ms" } as React.CSSProperties}>{figures.map(([k, v, c], i) => <div key={k} className={cx("min-w-0", i > 3 && "max-sm:hidden")}><dt className="text-[13px] text-dim">{k}</dt><dd className={cx("mt-0.5 truncate text-lg font-medium [font-stretch:110%]", c)}>{v}</dd></div>)}</dl>
          {rides && <p className="mt-5 flex items-center gap-5 text-sm text-dim"><span className="flex items-center gap-2"><ArrowDown size={15} className="motion-safe:animate-bounce" />Scroll to drive the line</span><a href="#figures" className="link">Skip to the figures</a></p>}
        </div>
      </div>
      {rides && <>
        <div ref={hud} aria-hidden className="gutter pointer-events-none invisible absolute inset-0 flex flex-col justify-end pb-8 opacity-0">
          <div className="absolute inset-x-0 top-0 h-2/5 bg-[linear-gradient(180deg,#0b0b0bcc,transparent)]" /><div className="absolute inset-x-0 bottom-0 h-1/3 bg-[linear-gradient(0deg,#0b0b0be6,transparent)]" />
          {marks.map((s, i) => <div key={s.title} ref={(el) => { captions.current[i] = el; }} className="gutter invisible absolute inset-x-0 top-[13svh] opacity-0"><p className="disp text-band">{s.title}</p><p className="mt-4 text-lg"><span className={cx("disp text-xl", tone(s.value))}>{f.whole(s.value, true)}</span><span className="ml-4 text-dim max-sm:mt-1 max-sm:ml-0 max-sm:block">{f.day(s.date)}, {s.note}</span></p></div>)}
          <div className="relative flex items-end justify-between gap-6"><div><p ref={date} className="text-base text-dim" /><p ref={total} /></div><p className="text-sm text-dim max-sm:hidden">Running total</p></div>
          <div className="relative mt-4 h-0.5 bg-white/20"><i ref={bar} className="absolute inset-0 origin-left bg-action" />{marks.map((s) => <i key={s.title} className="absolute -top-1 h-2.5 w-0.5 bg-white" style={{ left: `${s.t * 100}%` }} />)}</div>
          <div className="relative mt-2 flex justify-between text-[13px] text-dim"><span>{f.day(days[0].date)}</span><span>{f.day(days.at(-1)!.date)}</span></div>
        </div>
        <div ref={end} aria-hidden className="gutter pointer-events-none invisible absolute inset-x-0 top-[16svh] opacity-0"><p className="disp text-band">{f.whole(m.netProfit, true)}</p><p className="mt-4 text-lg text-dim">{count(m.settled)} settled bets later, this is where the line stands.</p></div>
      </>}
    </div>
  </section>;
}
