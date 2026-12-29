"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Dimension } from "@/lib/server/analytics";
import type { Metrics } from "@/lib/engine/metrics";
import { useApi, useOptions } from "./api";
import { Columns, Compare, profitTrend, Trend } from "./charts";
import { Reveal, Title } from "./motion";
import { FilterBar, useFilter } from "./filters";
import { count, percent, plain, tone, useFormat } from "./format";
import { MetricTable, type MetricRow } from "./metric-table";
import { MissingRates } from "./overview";
import { cx, Empty, Field, Input, Loading, Panel, Segmented } from "./ui";
import { Select } from "./menus";

interface Data { currency: string; unconverted: string[]; metrics: Metrics; series: { date: string; cumulative: number; yield: number | null; profit: number; turnover: number }[]; dims: Partial<Record<Dimension, MetricRow[]>>; clvByMonth: { month: string; avg: number | null; weighted: number | null; beat: number | null; n: number }[] }
const DIMS: [Dimension, string][] = [["sport", "Sport"], ["market", "Market"], ["competition", "Competition"], ["country", "Country"], ["bookmaker", "Bookmaker"], ["type", "Bet type"], ["side", "Back or lay"], ["stake", "Stake range"], ["weekday", "Day of the week"], ["hour", "Hour of the day"], ["month", "Month"], ["live", "Prematch or live"], ["tipster", "Tipster"], ["category", "Category"], ["tag", "Tag"]];
const NATURAL = new Set<Dimension>(["stake", "weekday", "hour", "month", "odds"]);

const PARTS = [["statistics", "Statistics"], ["breakdowns", "Breakdowns"], ["odds", "Odds"], ["clv", "Closing line value"]] as const;
const WITHOUT_CLV = PARTS.filter(([id]) => id !== "clv");

/** One long page with an index that keeps up as you scroll. */
export function AnalyticsPage() {
  const parts = useOptions()?.priced ? PARTS : WITHOUT_CLV, [here, setHere] = useState<string>("statistics"), index = useRef<HTMLElement>(null);
  useEffect(() => {
    let frame = 0;
    const read = () => { frame = 0; const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4, on = parts.filter(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < innerHeight * 0.38); setHere(end && on.length ? parts.at(-1)![0] : (on.at(-1)?.[0] ?? "statistics")); };
    const ask = () => { frame ||= requestAnimationFrame(read); };
    addEventListener("scroll", ask, { passive: true }); return () => { cancelAnimationFrame(frame); removeEventListener("scroll", ask); };
  }, [parts]);
  return <><FilterBar /><div className="lg:grid lg:grid-cols-[170px_minmax(0,1fr)] lg:gap-x-[clamp(32px,5vw,90px)]">
    <nav ref={index} aria-label="On this page" className="no-bar sticky top-16 z-10 -mx-[clamp(20px,4vw,72px)] flex gap-6 overflow-x-auto bg-bg px-[clamp(20px,4vw,72px)] lg:top-28 lg:mx-0 lg:block lg:self-start lg:bg-transparent lg:px-0">{parts.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={here === id ? "location" : undefined} className={cx("flex h-12 shrink-0 items-center gap-3 text-sm font-medium transition-colors lg:h-10", here === id ? "text-ink" : "text-faint hover:text-ink")}><i aria-hidden className={cx("h-0.5 bg-action transition-[width] duration-500 ease-drive", here === id ? "w-6" : "w-0")} />{label}</a>)}</nav>
    <div className="min-w-0 space-y-[clamp(72px,9vw,140px)] max-lg:pt-6">
      <Part id="statistics" title="Statistics"><Summary /></Part><Part id="breakdowns" title="Breakdowns"><Breakdown /></Part><Part id="odds" title="Odds"><Odds /></Part>{parts === PARTS && <Part id="clv" title="Closing line value" small><Clv /></Part>}
    </div></div></>;
}
const Part = ({ id, title, small, children }: { id: string; title: string; small?: boolean; children: ReactNode }) => <section id={id} className="scroll-mt-28"><Title text={title} className={cx("mb-8", small ? "text-[clamp(26px,5vw,82px)]" : "text-[clamp(36px,6vw,96px)]")} />{children}</section>;
function useData(dims: Dimension[], extra = "") {
  const { query } = useFilter();
  const { data, error, mutate } = useApi<Data>(`/api/breakdown?${query}&${dims.map((d) => `dim=${d}`).join("&")}${extra}`);
  // While the next answer loads, the previous one may lack the groups this view needs.
  return { data: data && dims.every((d) => data.dims[d]) ? data : undefined, loading: <Loading error={error} retry={() => mutate()} /> };
}
const None = () => <Panel><Empty title="No bets match these filters">Widen the date range or reset the filters.</Empty></Panel>;

function belowPeak(series: Data["series"]) {
  let peak = 0;
  return series.map((x) => { peak = Math.max(peak, x.cumulative); return { date: x.date, value: x.cumulative - peak }; });
}
function Summary() {
  const f = useFormat(), options = useOptions(), goal = options?.settings.roiGoal, priced = options?.priced, [view, setView] = useState<"profit" | "roi">("profit"), { data, loading } = useData(["type"]);
  if (!data) return loading;
  const m = data.metrics;
  if (!m.bets) return <None />;
  const groups: [string, [string, ReactNode, string][]][] = [
    ["Money", [
      ["Net profit", <span key="p" className={tone(m.netProfit)}>{f.money(m.netProfit, true)}</span>, "Payouts minus money risked, settled bets only"], ["Turnover", f.money(m.turnover), "Money risked on settled bets. A free bet adds nothing; a lay bet adds its liability"],
      ["Gross returns", f.money(m.grossReturns), "Everything paid back, stakes included"], ["Gross winnings", f.money(m.grossWinnings), "Profit of the winning bets alone"], ["Gross losses", f.money(m.grossLosses), "Loss of the losing bets alone"],
      ["ROI", <span key="y" className={tone(m.yield)}>{percent(m.yield, true, 2)}</span>, "Net profit ÷ turnover, also called yield"], ...(goal ? [[`Against your ${goal}% goal`, <span key="g" className={tone(m.netProfit - (m.turnover * goal) / 100)}>{f.money(Math.round(m.netProfit - (m.turnover * goal) / 100), true)}</span>, `Net profit compared with ${goal}% of turnover`] as [string, ReactNode, string]] : []), ["Profit factor", plain(m.profitFactor), "Gross winnings ÷ gross losses. Above 1 is profitable"]]],
    ["Bets", [
      ["Settled", count(m.settled), "Bets with a final result"], ["Win rate", percent(m.winRate, false, 2), "Wins ÷ (wins + losses). Half wins and half losses count as wins and losses; voids don't count"], ["Average odds", plain(m.avgOdds), "Of all bets, open ones included"],
      ["Average stake", f.money(m.avgStake), "Total staked ÷ bets, free bets included"], ["Median stake", f.money(m.medianStake), "Half of the stakes are smaller, half larger"], ["Open bets", `${count(m.pending)} (${f.money(m.pendingStake)} at risk)`, "Never counted as profit or turnover"]]],
    ["Risk", [
      ["Maximum drawdown", f.money(m.maxDrawdown), "Largest fall of total profit from an earlier high in this selection"], ["Longest winning streak", `${m.longestWin} bets`, "In order of placement, voids skipped"], ["Longest losing streak", `${m.longestLoss} bets`, "In order of placement, voids skipped"]]],
    ...(priced && (m.clvBets || m.evBets) ? [["Price", [
      ["Average CLV", percent(m.avgClv, true, 2), `Mean over ${count(m.clvBets)} bets with closing odds`], ["CLV by stake", percent(m.weightedClv, true, 2), "The same, with bigger stakes counting more"], ["Beat the closing odds", percent(m.beatClosing), "Share of those bets with a positive CLV"],
      ["Average expected value", percent(m.avgEv, true, 2), `Mean over ${count(m.evBets)} bets with your probability`]]] as [string, [string, ReactNode, string][]]] : []),
  ];
  const under = belowPeak(data.series);
  return <div className="space-y-14"><MissingRates list={data.unconverted} />
    <Panel title={view === "roi" ? "ROI so far" : "Total profit"} actions={<Segmented label="Chart" value={view} onChange={setView} options={[["profit", "Profit"], ["roi", "ROI"]]} />}><Reveal key={view} kind="wipe">{view === "roi" ? <Trend height={360} name="ROI so far" unit="percent" goal={goal} data={data.series.filter((x) => x.yield !== null).map((x) => ({ date: x.date, value: x.yield! }))} />
      : <Trend height={360} name="Total profit" goal={goal} data={profitTrend(data.series, goal).map((x, i) => ({ ...x, extra: [["That day", f.money(data.series[i].profit, true)]] }))} />}</Reveal></Panel>
    <div className="grid items-start gap-x-[clamp(32px,5vw,90px)] gap-y-14 xl:grid-cols-2">{groups.map(([title, rows]) => <Panel key={title} title={title}><dl className="figures">{rows.map(([k, v, why], i) => <Reveal key={k} kind="rule" wait={i * 40} className="flex items-baseline justify-between gap-6 py-3.5"><dt><span className="text-base">{k}</span><span className="block max-w-sm text-[13px] text-faint">{why}</span></dt><dd className="text-lg font-medium whitespace-nowrap">{v}</dd></Reveal>)}</dl></Panel>)}</div>
    <Panel title="Below the peak" note="How far total profit was under its earlier high on each day. The deepest dip is the maximum drawdown."><Reveal kind="wipe"><Trend height={240} name="Below the peak" data={under} /></Reveal></Panel></div>;
}

function Edges({ value, onSave, label, hint }: { value: string; onSave: (v: string) => void; label: string; hint: string }) {
  const [text, setText] = useState(value);
  const save = () => onSave(text.split(/[;,\s]+/).map((x) => x.trim()).filter((x) => x && Number(x) >= 0).join(","));
  return <form onSubmit={(e) => { e.preventDefault(); save(); }}><Field label={label} hint={hint}><Input className="sm:!w-80" value={text} onChange={(e) => setText(e.target.value)} onBlur={save} /></Field></form>;
}
type Measure = "profit" | "yield" | "winRate" | "bets";
const MEASURES = [["profit", "Profit"], ["yield", "ROI"], ["winRate", "Win rate"], ["bets", "Bets"]] as const;
function GroupChart({ rows, measure }: { rows: MetricRow[]; measure: Measure }) {
  const f = useFormat(), goal = useOptions()?.settings.roiGoal, pick = (m: Metrics) => (measure === "profit" ? m.netProfit : measure === "yield" ? m.yield : measure === "winRate" ? m.winRate : m.bets) ?? 0;
  return <Reveal key={rows.length + measure} kind="stand"><Columns height={340} signed={measure === "profit" || measure === "yield"} goal={measure === "yield" ? goal : null} name={MEASURES.find((x) => x[0] === measure)![1]} format={(v) => (measure === "profit" ? f.round(v) : measure === "bets" ? count(v) : percent(v))} data={rows.map((r) => ({ label: r.label, value: pick(r.metrics) }))} /></Reveal>;
}
function Breakdown() {
  const [dim, setDim] = useState<Dimension>("sport"), [edges, setEdges] = useState(""), [measure, setMeasure] = useState<Measure>("profit"), [picked, setPicked] = useState<string[]>([]);
  const { data, loading } = useData([dim], `&series=1${dim === "stake" && edges ? `&edges=${edges}` : ""}`), rows = data?.dims[dim] ?? [], shown = rows.filter((r) => r.metrics.bets), name = DIMS.find((d) => d[0] === dim)![1];
  const compared = picked.filter((k) => shown.some((r) => r.key === k)), top = NATURAL.has(dim) ? shown : [...shown].sort((a, b) => b.metrics.turnover - a.metrics.turnover).slice(0, 14);
  return <div className="space-y-12">
    <div className="flex flex-wrap items-end gap-3"><Field label="Break down by"><Select className="!w-56" value={dim} options={DIMS} onChange={(v) => { setDim(v as Dimension); setPicked([]); }} /></Field>
      {dim === "stake" && <Edges label="Ranges start at" hint="For example 0, 100, 250, 500" value={edges} onSave={setEdges} />}</div>
    {!data ? loading : !shown.length ? <None /> : <>
      <Panel title={`${MEASURES.find((x) => x[0] === measure)![1]} by ${name.toLowerCase()}`} note={top.length < shown.length ? `The ${top.length} with the highest turnover` : undefined} actions={<Segmented label="Measure" value={measure} onChange={setMeasure} options={MEASURES} />}><GroupChart rows={top} measure={measure} /></Panel>
      {compared.length > 1 && <Panel title="Profit compared"><Compare series={compared.map((k) => shown.find((r) => r.key === k)!).map((r) => ({ name: r.label, points: (r.series ?? []).map((p) => ({ date: p.date, value: p.cumulative })) }))} /></Panel>}
      <Panel flush title={`${count(shown.length)} groups`} note={dim === "tag" ? "A bet can be in several groups, so these rows don't add up to the total" : dim === "sport" ? "An accumulator across sports counts once, under Mixed" : "Tick two to five rows to compare them"}><MetricTable key={dim} rows={shown} name={name} natural={NATURAL.has(dim)} picked={compared} onPick={NATURAL.has(dim) ? undefined : setPicked} /></Panel></>}
  </div>;
}
function Odds() {
  const [edges, setEdges] = useState(""), [measure, setMeasure] = useState<Measure>("yield"), { data, loading } = useData(["odds"], edges ? `&edges=${edges}` : "");
  return <div className="space-y-12"><Edges label="Ranges start at" hint="Leave empty for the standard ranges. For example 1, 1.7, 1.8, 1.9, 2" value={edges} onSave={setEdges} />
    {!data ? loading : !data.metrics.bets ? <None /> : <><Panel title={`${MEASURES.find((x) => x[0] === measure)![1]} by odds`} actions={<Segmented label="Measure" value={measure} onChange={setMeasure} options={MEASURES} />}><GroupChart rows={data.dims.odds!} measure={measure} /></Panel><Panel flush title="Odds ranges" note="Each range includes its first number"><MetricTable rows={data.dims.odds!} name="Odds" natural /></Panel></>}</div>;
}
function Clv() {
  const f = useFormat(), [by, setBy] = useState<"bookmaker" | "sport" | "category">("bookmaker"), { data, loading } = useData(["bookmaker", "sport", "category"]);
  if (!data) return loading;
  const m = data.metrics, rows = data.dims[by]!.filter((r) => r.metrics.clvBets);
  const explain = <Panel title="How CLV is worked out"><div className="max-w-3xl space-y-2 text-sm text-dim"><p><b className="font-semibold text-ink">CLV = (your odds ÷ closing odds − 1) × 100</b>, always in decimal odds. For a lay bet the division is turned around, since lower odds are better there.</p>
    <p>Positive means you got a better price than the market&apos;s last one: 2.10 against a close of 2.00 is +5%. Negative means the price moved against you. It is about the price only and says nothing about one bet&apos;s result.</p><p>Closing odds are used as you enter them, with the bookmaker&apos;s margin still in. A fair price without the margin would be higher, so beating a soft bookmaker&apos;s close by 1–2% is not proof of an edge. Use the same source, such as Pinnacle, for every bet.</p></div></Panel>;
  if (!m.clvBets) return <div className="space-y-12"><Panel><Empty title="No closing odds yet">Open a bet and fill in Closing odds, or import a file with a closing odds column. CLV appears here from the first one.</Empty></Panel>{explain}</div>;
  return <div className="space-y-12">
    <Panel flush><dl className="grid grid-cols-2 gap-x-8 gap-y-8 pt-5 sm:grid-cols-4">{([["Average CLV", percent(m.avgClv, true, 2), tone(m.avgClv)], ["CLV by stake", percent(m.weightedClv, true, 2), tone(m.weightedClv)], ["Beat the close", percent(m.beatClosing), ""], ["Bets with closing odds", `${count(m.clvBets)} of ${count(m.bets)}`, ""]] as const).map(([k, v, c]) => <div key={k} ><dt className="text-sm text-dim">{k}</dt><dd className={cx("disp mt-2 text-[clamp(22px,2.4vw,38px)]", c)}>{v}</dd></div>)}</dl></Panel>
    {m.clvBets < 100 && <p className="text-sm text-dim">{count(m.clvBets)} bets is too few to judge by. The average settles down after a few hundred.</p>}
    <Panel title="Average CLV by month"><Columns signed name="Average CLV" format={(v) => percent(v, true)} height={220} data={data.clvByMonth.map((c) => ({ label: c.month, value: c.avg ?? 0 }))} /></Panel>
    <Panel flush title="CLV by group" actions={<Segmented label="Group" value={by} onChange={setBy} options={[["bookmaker", "Bookmaker"], ["sport", "Sport"], ["category", "Category"]]} />}>{rows.length ? <div className="scroll-thin relative overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-y border-line text-right text-[13px] text-dim">{["Group", "Bets", "Average CLV", "CLV by stake", "Beat the close", "ROI, all bets"].map((h, i) => <th key={h} className={cx("h-11 px-4 font-semibold whitespace-nowrap", !i && "text-left")}>{h}</th>)}</tr></thead>
      <tbody>{[...rows].sort((a, b) => b.metrics.clvBets - a.metrics.clvBets).map((r) => <tr key={r.key} className="border-b border-line text-right last:border-0"><td className="h-12 px-4 pl-0 text-left">{r.label}</td><td className="px-4">{count(r.metrics.clvBets)}</td><td className={cx("px-4", tone(r.metrics.avgClv))}>{percent(r.metrics.avgClv, true, 2)}</td><td className={cx("px-4", tone(r.metrics.weightedClv))}>{percent(r.metrics.weightedClv, true, 2)}</td><td className="px-4">{percent(r.metrics.beatClosing)}</td><td className={cx("px-4", tone(r.metrics.yield))} title={f.money(r.metrics.netProfit, true)}>{percent(r.metrics.yield, true)}</td></tr>)}</tbody></table></div> : <Empty title="No groups with closing odds" />}</Panel>{explain}</div>;
}
