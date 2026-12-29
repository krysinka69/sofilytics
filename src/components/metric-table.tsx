"use client";
import { useOptions } from "./api";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Metrics } from "@/lib/engine/metrics";
import { count, percent, plain, tone, useFormat, type Format } from "./format";
import { cx } from "./ui";
import { Spark } from "./charts";

export interface MetricRow { key: string; label: string; metrics: Metrics; series?: { date: string; cumulative: number }[] }
type Col = [string, string, (m: Metrics) => number | null, (m: Metrics, f: Format) => ReactNode];
const COLS: Col[] = [
  ["bets", "Bets", (m) => m.bets, (m) => count(m.bets)], ["turnover", "Turnover", (m) => m.turnover, (m, f) => f.whole(m.turnover)],
  ["profit", "Profit", (m) => m.netProfit, (m, f) => <span className={tone(m.netProfit)}>{f.whole(m.netProfit, true)}</span>],
  ["yield", "ROI", (m) => m.yield, (m) => <span className={tone(m.yield)}>{percent(m.yield, true)}</span>], ["win", "Win rate", (m) => m.winRate, (m) => percent(m.winRate)],
  ["odds", "Avg odds", (m) => m.avgOdds, (m) => plain(m.avgOdds)], ["stake", "Avg stake", (m) => m.avgStake, (m, f) => f.whole(m.avgStake)],
  ["clv", "Avg CLV", (m) => m.avgClv, (m) => <span className={tone(m.avgClv)}>{percent(m.avgClv, true)}</span>], ["dd", "Max drawdown", (m) => m.maxDrawdown, (m, f) => f.whole(m.maxDrawdown)],
];
/** One row per group, sortable by any figure. */
export function MetricTable({ rows, name, natural, picked, onPick, extra }: { rows: MetricRow[]; name: string; natural?: boolean; picked?: string[]; onPick?: (keys: string[]) => void; extra?: (key: string) => ReactNode }) {
  const f = useFormat(), [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(natural ? null : { key: "profit", dir: -1 });
  const col = COLS.find((c) => c[0] === sort?.key), sorted = col && sort ? [...rows].sort((a, b) => { const x = col[2](a.metrics), y = col[2](b.metrics); return x === null ? 1 : y === null ? -1 : (x - y) * sort.dir; }) : rows;
  const series = rows.some((r) => r.series), priced = useOptions()?.priced, cols = priced && rows.some((r) => r.metrics.clvBets) ? COLS : COLS.filter((c) => c[0] !== "clv");
  return <div className="scroll-thin relative overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-field text-[13px] text-dim">{onPick && <th className="w-9"><span className="sr-only">Compare</span></th>}
    <th className="sticky left-0 h-11 bg-bg pr-3 text-left font-medium"><button type="button" onClick={() => setSort(null)}>{name}</button></th>{series && <th className="w-32 min-w-28 px-2 text-left font-medium whitespace-nowrap">Profit over time</th>}
    {cols.map(([k, label]) => <th key={k} className="p-0 font-medium" aria-sort={sort?.key === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}><button type="button" onClick={() => setSort({ key: k, dir: sort?.key === k && sort.dir === -1 ? 1 : -1 })} className={cx("flex h-11 w-full items-center justify-end gap-1 px-3 whitespace-nowrap hover:text-ink", sort?.key === k && "text-ink")}>{label}{sort?.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button></th>)}{extra && <th><span className="sr-only">Actions</span></th>}</tr></thead>
    <tbody>{sorted.map((r) => <tr key={r.key} className="border-b border-line last:border-0 transition-colors hover:bg-raised/60">{onPick && <td className="pr-3"><input type="checkbox" aria-label={`Compare ${r.label}`} checked={picked?.includes(r.key) ?? false} disabled={!picked?.includes(r.key) && (picked?.length ?? 0) >= 5} onChange={(e) => onPick(e.target.checked ? [...(picked ?? []), r.key] : (picked ?? []).filter((k) => k !== r.key))} /></td>}
      <td className="sticky left-0 h-13 max-w-60 truncate bg-bg pr-3 text-base font-medium [font-stretch:112%]" title={r.label}>{r.label}</td>{series && <td className="px-2"><Spark points={(r.series ?? []).map((p) => p.cumulative)} /></td>}
      {cols.map(([k, , , show]) => <td key={k} className="figure px-3 text-right text-[15px] whitespace-nowrap">{show(r.metrics, f)}</td>)}{extra && <td className="px-2 text-right whitespace-nowrap">{extra(r.key)}</td>}</tr>)}</tbody></table></div>;
}
