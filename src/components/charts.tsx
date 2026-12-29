"use client";
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CSSProperties, ReactNode } from "react";
import { compact, count, percent, tone, useFormat } from "./format";
import { Reveal } from "./motion";
import { cx } from "./ui";

const axis = { tick: { fill: "var(--faint)", fontSize: 12 }, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--line)" />;
export const SERIES = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)"];

function Tip({ title, rows }: { title: ReactNode; rows: [string, ReactNode, string?][] }) {
  return <div className="border-l-2 border-action bg-raised px-3.5 py-2.5 text-[13px]"><p className="mb-1 text-dim">{title}</p>
    {rows.map(([k, v, color]) => <p key={k} className="flex items-center justify-between gap-5"><span className="flex items-center gap-1.5 text-dim">{color && <i className="h-0.5 w-3" style={{ background: color }} />}{k}</span><span className="font-semibold">{v}</span></p>)}</div>;
}
const shortDay = (iso: string) => { const [y, m, d] = iso.split("-"); return d ? `${+d}. ${+m}.` : `${+m}/${y.slice(2)}`; };

/** The ROI aimed for as a dashed line. The band beneath it keeps it visible where it crosses bars of the same green. */
const goalLine = (goal?: number | null, band = false) => goal ? [
  band && <ReferenceLine key="band" y={goal} ifOverflow="extendDomain" stroke="var(--bg)" strokeWidth={5} />,
  <ReferenceLine key="goal" y={goal} ifOverflow="extendDomain" stroke="var(--pos)" strokeWidth={2} strokeDasharray="7 5" label={{ value: `${goal}% ROI`, position: "insideBottomRight", fill: "var(--pos)", fontSize: 13, fontWeight: 600, offset: 8, stroke: "var(--bg)", strokeWidth: 8, paintOrder: "stroke" }} />] : null;
/** Total profit day by day, next to what it would be had every stake so far returned the goal. */
export function profitTrend(days: { date: string; cumulative: number; turnover: number }[], goal: number | null | undefined): TrendPoint[] {
  let staked = 0;
  return days.map((d) => { staked += d.turnover; return { date: d.date, value: d.cumulative, ...(goal ? { pace: Math.round((staked * goal) / 100) } : {}) }; });
}

export interface TrendPoint { date: string; value: number; /** where the goal would be */ pace?: number; extra?: [string, string][] }
/** One measure over time, as an area from zero. */
export function Trend({ data, name, unit = "money", height = 260, goal }: { data: TrendPoint[]; name: string; unit?: "money" | "percent"; height?: number; goal?: number | null }) {
  const f = useFormat();
  const show = (v: number) => (unit === "money" ? f.money(v, !/balance|bankroll/i.test(name)) : percent(v, true, 2));
  const paced = !!goal && data.some((d) => d.pace !== undefined);
  return <>{paced && <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-dim"><li className="flex items-center gap-2.5"><i className="h-0.5 w-6 bg-ink" />{name}</li><li className="flex items-center gap-2.5"><i className="w-6 border-t-2 border-dashed border-pos" />At {goal}% ROI</li></ul>}
    <ResponsiveContainer width="100%" height={height}><ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>{grid}
    <XAxis dataKey="date" {...axis} tickFormatter={shortDay} minTickGap={48} /><YAxis {...axis} width={48} tickFormatter={(v) => (unit === "money" ? compact(v) : `${v}%`)} domain={["auto", "auto"]} />
    <ReferenceLine y={0} stroke="var(--faint)" />{unit === "percent" && goalLine(goal)}
    <Tooltip cursor={{ stroke: "var(--faint)" }} content={({ active, payload }) => { const p = payload?.[0]?.payload as TrendPoint | undefined; return active && p ? <Tip title={f.day(p.date)} rows={[[name, show(p.value)], ...(p.pace === undefined ? [] : [[`At ${goal}% ROI`, show(p.pace)], [p.value >= p.pace ? "Ahead by" : "Behind by", f.money(Math.abs(p.value - p.pace))]] as [string, string][]), ...(p.extra ?? [])]} /> : null; }} />
    <Area dataKey="value" stroke="var(--ink)" strokeWidth={2.25} fill="var(--ink)" fillOpacity={0.08} isAnimationActive={false} activeDot={{ r: 4, stroke: "var(--bg)", strokeWidth: 2 }} baseValue={unit === "money" ? 0 : undefined} />
    {paced && <Line dataKey="pace" stroke="var(--pos)" strokeWidth={2} strokeDasharray="7 5" dot={false} activeDot={{ r: 4, fill: "var(--pos)", stroke: "var(--bg)", strokeWidth: 2 }} isAnimationActive={false} />}
  </ComposedChart></ResponsiveContainer></>;
}
/** Gains above the line, losses below it. */
export function ProfitBars({ data, height = 220, label }: { data: { date: string; profit: number; bets: number; turnover: number }[]; height?: number; label: (iso: string) => string }) {
  const f = useFormat();
  return <ResponsiveContainer width="100%" height={height}><BarChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>{grid}
    <XAxis dataKey="date" {...axis} tickFormatter={shortDay} minTickGap={36} /><YAxis {...axis} width={48} tickFormatter={compact} /><ReferenceLine y={0} stroke="var(--faint)" />
    <Tooltip cursor={{ fill: "var(--raised)" }} content={({ active, payload }) => { const p = payload?.[0]?.payload; return active && p ? <Tip title={label(p.date)} rows={[["Profit", f.money(p.profit, true)], ["Bets", count(p.bets)], ["Turnover", f.money(p.turnover)]]} /> : null; }} />
    <Bar dataKey="profit" maxBarSize={34} radius={0} isAnimationActive={false}>{data.map((d) => <Cell key={d.date} fill={d.profit >= 0 ? "var(--pos)" : "var(--neg)"} />)}</Bar>
  </BarChart></ResponsiveContainer>;
}
export function Columns({ data, height = 180, name = "Bets", format = count, signed, goal }: { data: { label: string; value: number }[]; height?: number; name?: string; format?: (v: number) => string; signed?: boolean; goal?: number | null }) {
  return <ResponsiveContainer width="100%" height={height}><BarChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>{grid}
    <XAxis dataKey="label" {...axis} minTickGap={12} /><YAxis {...axis} width={56} tickFormatter={(v) => format(v)} />{signed && <ReferenceLine y={0} stroke="var(--faint)" />}
    <Tooltip cursor={{ fill: "var(--raised)" }} content={({ active, payload }) => { const p = payload?.[0]?.payload; return active && p ? <Tip title={p.label} rows={[[name, format(p.value)]]} /> : null; }} />
    <Bar dataKey="value" maxBarSize={34} radius={0} isAnimationActive={false}>{data.map((d) => <Cell key={d.label} fill={!signed ? "var(--ink)" : d.value >= 0 ? "var(--pos)" : "var(--neg)"} />)}</Bar>{goalLine(goal, true)}
  </BarChart></ResponsiveContainer>;
}
export interface CompareSeries { name: string; points: { date: string; value: number }[] }
/** Up to five lines on one scale. Each line holds its last value between its own points. */
export function Compare({ series, height = 260 }: { series: CompareSeries[]; height?: number }) {
  const f = useFormat(), shown = series.slice(0, SERIES.length), dates = [...new Set(shown.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const maps = shown.map((s) => new Map(s.points.map((p) => [p.date, p.value])));
  const last: (number | undefined)[] = [];
  const data = dates.map((date) => { const row: Record<string, number | string | undefined> = { date }; maps.forEach((m, i) => { last[i] = m.get(date) ?? last[i]; row[`v${i}`] = last[i]; }); return row; });
  return <div><ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-dim">{shown.map((s, i) => <li key={s.name} className="flex items-center gap-1.5"><i className="h-0.5 w-3.5" style={{ background: SERIES[i] }} />{s.name}</li>)}</ul>
    <ResponsiveContainer width="100%" height={height}><LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>{grid}
      <XAxis dataKey="date" {...axis} tickFormatter={shortDay} minTickGap={48} /><YAxis {...axis} width={48} tickFormatter={compact} domain={["auto", "auto"]} /><ReferenceLine y={0} stroke="var(--faint)" />
      <Tooltip cursor={{ stroke: "var(--faint)" }} content={({ active, payload }) => { const p = payload?.[0]?.payload; return active && p ? <Tip title={f.day(p.date)} rows={shown.map((s, i) => [s.name, f.money(p[`v${i}`], false), SERIES[i]])} /> : null; }} />
      {shown.map((s, i) => <Line key={s.name} dataKey={`v${i}`} stroke={SERIES[i]} strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, stroke: "var(--bg)", strokeWidth: 2 }} />)}
    </LineChart></ResponsiveContainer></div>;
}
export function Spark({ points }: { points: number[] }) {
  if (points.length < 2) return <span className="text-xs text-faint">–</span>;
  const lo = Math.min(0, ...points), hi = Math.max(0, ...points), y = (v: number) => 26 - ((v - lo) / (hi - lo || 1)) * 24;
  return <svg viewBox="0 0 120 28" preserveAspectRatio="none" className="h-full min-h-7 w-full max-h-12" aria-hidden><line x1="0" x2="120" y1={y(0)} y2={y(0)} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
    <polyline fill="none" stroke="var(--ink)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" points={points.map((v, i) => `${(i / (points.length - 1)) * 120},${y(v)}`).join(" ")} /></svg>;
}
/** Ranked categories as wide bars from a shared zero line: losses to the left, gains to the right. */
export function RankBars({ rows, limit = 9 }: { rows: { key: string; label: string; bets: number; profit: number; yield: number | null }[]; limit?: number }) {
  const f = useFormat();
  // With too many rows, keep the ones that moved the most money, in the order given.
  const keep = new Set([...rows].sort((a, b) => Math.abs(b.profit) - Math.abs(a.profit)).slice(0, limit).map((r) => r.key)), shown = rows.filter((r) => keep.has(r.key));
  const lo = Math.min(0, ...shown.map((r) => r.profit)), hi = Math.max(0, ...shown.map((r) => r.profit)), span = hi - lo || 1, zero = (-lo / span) * 100;
  return <><ul>{shown.map((r, i) => <Reveal as="li" kind="rule" wait={i * 45} key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(0,22%)_minmax(0,1fr)_auto]">
    <span className="min-w-0"><span className="block truncate text-lg font-medium [font-stretch:112%]" title={r.label}>{r.label}</span><span className="text-[13px] text-faint">{count(r.bets)} bets</span></span>
    <span aria-hidden className="relative h-9 max-sm:order-last max-sm:col-span-2 max-sm:h-4"><i className="absolute inset-y-[-8px] w-px bg-field" style={{ left: `${zero}%` }} /><i className={cx("grow absolute inset-y-0", r.profit >= 0 ? "bg-pos" : "bg-neg")} style={{ left: `${r.profit >= 0 ? zero : zero - (Math.abs(r.profit) / span) * 100}%`, width: `${(Math.abs(r.profit) / span) * 100}%`, "--from": r.profit >= 0 ? "left" : "right", "--wait": `${120 + i * 45}ms` } as CSSProperties} /></span>
    <span className="min-w-32 text-right"><span className={cx("block text-lg font-medium", tone(r.profit))}>{f.whole(r.profit, true)}</span><span className="text-[13px] text-dim">{percent(r.yield, true)} ROI</span></span></Reveal>)}</ul>
    {rows.length > shown.length && <p className="pt-4 text-sm text-faint">{rows.length - shown.length} smaller not shown. Analytics lists them all.</p>}</>;
}
