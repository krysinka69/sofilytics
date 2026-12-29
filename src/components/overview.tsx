"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { APP, VIEW_ONLY } from "@/lib/brand";
import { filterToParams } from "@/lib/filters";
import type { Choice, Overview } from "@/lib/server/analytics";
import type { BetView } from "@/lib/server/bets";
import { api, useApi, useOptions, useRefresh } from "./api";
import { Calendar } from "./calendar";
import { Columns, ProfitBars, RankBars } from "./charts";
import { FilterBar, useFilter } from "./filters";
import { count, percent, plain, STATUS_LABEL, tone, useFormat } from "./format";
import { CountUp, Reveal, Title } from "./motion";
import { Ride } from "./ride";
import { useShell } from "./shell";
import { BetTags, StatusText } from "./status";
import { Button, cx, Empty, Figure, Loading, Panel, Segmented, useAction } from "./ui";

export const MissingRates = ({ list }: { list?: string[] }) => list?.length ? <p role="alert" className="border-l-2 border-warn bg-warn/10 px-4 py-3 text-sm">Bets in {list.join(", ")} are left out because there is no exchange rate for them.{!VIEW_ONLY && <> <Link href="/settings" className="link">Add one in Settings</Link>.</>}</p> : null;

export function OverviewPage() {
  const { query } = useFilter(), options = useOptions(), { data, error, mutate } = useApi<Overview>(`/api/overview?${query}`);
  if (options && !options.betCount) return <FirstRun />;
  if (!data) return <div className="gutter min-h-svh pt-10"><Loading error={error} retry={() => mutate()} /></div>;
  if (!data.metrics.bets) return <div className="gutter min-h-[80svh] space-y-6 pt-10"><FilterBar /><Empty title="No bets match these filters">Widen the date range or reset the filters.</Empty></div>;
  return <Body data={data} query={query} />;
}
function FirstRun() {
  const { openSync, editBet } = useShell(), refresh = useRefresh(), [act, busy] = useAction();
  const row = (title: string, text: string, action: ReactNode, i: number) => <Reveal as="li" kind="rule" wait={i * 90} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-8"><div className="max-w-xl"><p className="disp text-xl">{title}</p><p className="mt-2 text-base text-dim">{text}</p></div>{action}</Reveal>;
  return <ul>
    {openSync && row("Read them from your accounts", "You sign in yourself, in a browser window that opens. Choose Bet-Analytix first to move your whole history over, then your bookmakers.", <Button variant="primary" onClick={openSync}>Sync bets</Button>, 0)}
    {row("Import a file", "A Bet-Analytix export or any other CSV. You see every row before anything is saved.", <Link href="/bets/import" className="caps inline-flex h-11 items-center border border-field px-5 hover:border-ink hover:bg-ink hover:text-bg max-sm:h-12">Import a file</Link>, 1)}
    {row("Add one by hand", "Press N on any page to open the same form.", <Button onClick={() => editBet()}>Add bet</Button>, 2)}
    {row("Look around with demo data", "356 made-up bets in their own bankrolls. One click removes them.", <Button busy={busy} onClick={() => act(async () => { await api("/api/demo", "POST"); await refresh(); }, "Demo data loaded")}>Load demo data</Button>, 3)}
  </ul>;
}

/** A full-width stretch of the page. Its heading rises into place as it comes into view. */
function Band({ title, note, actions, children, theme, id }: { title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; theme?: "light" | "dark"; id?: string }) {
  return <section id={id} data-theme={theme} className="gutter bg-bg py-[clamp(56px,7.6vw,116px)]"><header className="mb-[clamp(28px,4vw,64px)]"><Title text={title} className="text-band" />
    {(note || actions) && <div className="mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4"><p className="max-w-2xl text-base text-dim">{note}</p>{actions}</div>}</header>{children}</section>;
}
function Body({ data: d, query }: { data: Overview; query: string }) {
  const f = useFormat(), options = useOptions(), m = d.metrics, p = d.previous?.metrics, other = options?.settings.theme === "light" ? "dark" : "light";
  const [step, setStep] = useState<"day" | "week" | "month">("week"), [kind, setKind] = useState<"market" | "league">("market"), [cat, setCat] = useState<"sport" | "market" | "odds" | "type" | "bookmaker">("sport");
  const period = (iso: string) => step === "week" ? `Week of ${f.day(iso)}` : step === "month" ? iso : f.day(iso);
  const was = (v: string) => (p?.settled ? `${v} in the previous period` : undefined);
  return <>
    <Ride data={d} />
    {d.unconverted.length > 0 && <div className="gutter pt-8"><MissingRates list={d.unconverted} /></div>}
    <Band id="figures" title="The figures">
      <dl className="grid gap-x-[clamp(32px,6vw,110px)] lg:grid-cols-2">
        <Big label="ROI" value={m.yield} show={(v) => percent(v, true, 2)} className={tone(m.yield)} note={was(percent(p?.yield, true, 2)) ?? "Net profit ÷ money risked"} />
        <Big label="Win rate" value={m.winRate} show={(v) => percent(v)} note={was(percent(p?.winRate)) ?? `${count(m.wins)} won, ${count(m.losses)} lost, ${count(m.pushes)} void`} wait={120} />
        <Big label="Turnover" value={m.turnover} show={(v) => f.whole(v)} note={was(f.whole(p?.turnover)) ?? `${count(m.settled)} settled bets`} />
        <Big label="Average odds" value={m.avgOdds} show={(v) => plain(v)} note={was(plain(p?.avgOdds)) ?? "All bets, open ones included"} wait={120} />
      </dl>
      <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-4">{([
        ["Average stake", f.whole(m.avgStake), `median ${f.whole(m.medianStake)}`], ["Biggest drawdown", f.whole(m.maxDrawdown), "fall from an earlier high"], ["Longest winning run", `${count(m.longestWin)} bets`, `losing run ${count(m.longestLoss)}`], ["Bankroll now", f.whole(d.balance.current), "all chosen bankrolls"],
        ...(options?.priced && m.clvBets ? [["Average CLV", percent(m.avgClv, true, 2), `${count(m.clvBets)} bets with closing odds`, tone(m.avgClv)], ["Beat the close", percent(m.beatClosing), "of those bets"]]
          : [["Profit per bet", f.whole(m.settled ? m.netProfit / m.settled : null, true), "average of all settled bets", tone(m.netProfit)], ["Profit factor", plain(m.profitFactor), "winnings ÷ losses"]]), ["Open bets", count(m.pending), `${f.whole(m.pendingStake)} at risk`], ["Open returns", f.whole(m.pendingReturns), "if all of them win"],
      ] as [string, string, string, string?][]).map(([k, v, s, c], i) => <Reveal key={k} wait={(i % 4) * 70}><dt className="text-sm text-dim">{k}</dt><dd className={cx("mt-1 text-xl font-medium [font-stretch:112%]", c)}>{v}</dd><dd className="mt-1 text-[13px] text-faint">{s}</dd></Reveal>)}</dl>
    </Band>
    <Band theme={other} title="Where it comes from" actions={<Segmented label="Category" value={cat} onChange={setCat} options={[["sport", "Sport"], ["market", "Market"], ["odds", "Odds"], ["type", "Bet type"], ["bookmaker", "Bookmaker"]]} />} note={cat === "odds" ? "Profit by the odds you took, lowest first." : "Ranked by profit. Bars to the left lost money."}>
      <RankBars key={`from ${cat}`} rows={d.by[cat].filter((r) => r.bets)} limit={9} />
      <div className="mt-20 mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4"><p className="max-w-2xl text-base text-dim">Single bets by {kind === "market" ? "market" : "league"}, with at least {d.works.atLeast} settled. A short run can still be luck.</p><Segmented label="Compare" value={kind} onChange={setKind} options={[["market", "Markets"], ["league", "Leagues"]]} /></div>
      <div key={`works ${kind}`} className="grid gap-x-[clamp(32px,6vw,110px)] gap-y-12 md:grid-cols-2"><Works title="What works" rows={d.works[kind].best} empty={`No ${kind} has made money often enough yet.`} /><Works title="What doesn't" rows={d.works[kind].worst} empty={`No ${kind} has lost money often enough yet.`} /></div>
    </Band>
    <Calendar key={d.day.at(-1)?.date} days={d.day} />
    <Band title="Good weeks, bad weeks" actions={<Segmented label="Period" value={step} onChange={setStep} options={[["day", "Day"], ["week", "Week"], ["month", "Month"]]} />} note="Profit and loss for each period, by the day a bet was placed.">
      <Reveal key={step} kind="wipe"><ProfitBars data={d[step]} label={period} height={400} /></Reveal>
      <div className="mt-20 grid gap-x-[clamp(32px,6vw,110px)] gap-y-12 lg:grid-cols-2"><Panel title="How they ended"><Results rows={d.results} /></Panel><Panel title="What you stake" note={`Bets per stake range, ${f.unit}`}><Reveal kind="stand"><Columns data={d.stakes.map((s) => ({ label: s.label.replace(/\.99$/, ""), value: s.n }))} /></Reveal></Panel></div>
    </Band>
    <Recent query={query} />
  </>;
}
/** One side of what works and what doesn't. Every row opens the bets behind it. */
function Works({ title, rows, empty }: { title: string; rows: Choice[]; empty: string }) {
  const f = useFormat(), { filter } = useFilter();
  return <Panel title={title}>{rows.length ? <ul>{rows.map((r, i) => <Reveal as="li" kind="rule" wait={i * 60} key={r.key}><Link href={`/bets?${filterToParams({ ...filter, ...r.filter })}`} prefetch={false} className="group flex items-center justify-between gap-6 py-4">
    <span className="min-w-0"><span className="block text-lg font-medium underline decoration-transparent sm:truncate underline-offset-4 transition-colors [font-stretch:112%] group-hover:decoration-current" title={r.label}>{r.label}</span><span className="text-[13px] text-faint">{r.note && `${r.note}, `}{count(r.bets)} bets</span></span>
    <span className="shrink-0 text-right"><span className={cx("block text-lg font-medium whitespace-nowrap", tone(r.profit))}>{f.whole(r.profit, true)}</span><span className="text-[13px] text-dim">{percent(r.yield, true)} ROI</span></span></Link></Reveal>)}</ul> : <p className="text-sm text-faint">{empty}</p>}</Panel>;
}
function Big({ label, value, show, note, className, wait }: { label: string; value: number | null; show: (v: number | null | undefined) => string; note?: ReactNode; className?: string; wait?: number }) {
  return <Reveal kind="rule" wait={wait} className="min-w-0 pt-5 pb-10"><dt className="text-base text-dim">{label}</dt><dd className={cx("disp mt-4 text-[clamp(40px,5.6vw,100px)] whitespace-nowrap", className)}><CountUp value={value} show={show} /></dd>{note && <dd className="mt-3 text-sm text-faint">{note}</dd>}</Reveal>;
}
const RESULT_COLOR = { won: "var(--pos)", half_won: "color-mix(in srgb, var(--pos) 55%, var(--bg))", cashed_out: "var(--s1)", void: "var(--faint)", pending: "var(--warn)", half_lost: "color-mix(in srgb, var(--neg) 55%, var(--bg))", lost: "var(--neg)" } as const;
function Results({ rows }: { rows: Overview["results"] }) {
  const total = rows.reduce((s, r) => s + r.n, 0), order = Object.keys(RESULT_COLOR) as (keyof typeof RESULT_COLOR)[];
  const list = order.map((s) => ({ s, n: rows.find((r) => r.status === s)?.n ?? 0 })).filter((r) => r.n);
  return <><Reveal kind="wipe" className="mb-5 flex h-14 gap-0.5">{list.map((r) => <i key={r.s} title={`${STATUS_LABEL[r.s]}: ${r.n}`} style={{ flexGrow: r.n, background: RESULT_COLOR[r.s] }} className="min-w-0.5" />)}</Reveal>
    <ul className="grid gap-x-10 text-sm sm:grid-cols-2">{list.map((r) => <li key={r.s} className="flex items-center justify-between border-b border-line py-2.5"><span className="flex items-center gap-2.5"><i className="size-2.5" style={{ background: RESULT_COLOR[r.s] }} />{STATUS_LABEL[r.s]}</span><span><b className="font-semibold">{count(r.n)}</b><span className="ml-2 inline-block w-14 text-right text-dim">{percent((r.n / total) * 100)}</span></span></li>)}</ul></>;
}
function Recent({ query }: { query: string }) {
  const f = useFormat(), { editBet, openSync } = useShell(), { data } = useApi<{ bets: BetView[] }>(`/api/bets?${query}&size=8`);
  return <section className="gutter bg-bg pt-[clamp(56px,7.6vw,116px)]"><header className="mb-8 flex flex-wrap items-end justify-between gap-6"><Title text="Latest bets" className="text-band" /></header>
    <ul>{data?.bets.map((b, i) => <Reveal as="li" kind="rule" wait={i * 50} key={b.id}><button type="button" disabled={VIEW_ONLY} onClick={() => editBet(b)} className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 py-4 text-left disabled:cursor-default transition-[padding] duration-300 hover:bg-raised/50 hover:pl-4 sm:grid-cols-[130px_minmax(0,1fr)_110px_60px_110px_130px]">
      <span className="text-sm text-dim max-sm:hidden">{f.dateTime(b.placedAt)}</span><span className="min-w-0"><span className="flex items-center gap-2"><span className="truncate text-base font-medium [font-stretch:112%]">{b.event}</span><BetTags bet={b} /></span><span className="block truncate text-sm text-faint">{b.selection || b.market || `${b.legs.length} selections`}</span></span>
      <span className="truncate text-sm text-dim max-sm:hidden">{b.bookmaker}</span><span className="figure text-right text-base max-sm:hidden">{f.odds(b.odds)}</span><span className="text-sm max-sm:hidden"><StatusText status={b.status} /></span><Figure className={cx("text-right text-lg", tone(b.profit))}>{b.profit === null ? "Open" : f.amount(b.profit, true)}</Figure></button></Reveal>)}</ul>
    <div className="mt-10 flex flex-wrap gap-2 pb-24"><Link href={`/bets?${query}`} className="caps inline-flex h-11 items-center border border-field px-5 hover:border-ink hover:bg-ink hover:text-bg max-sm:h-12">See all bets</Link>{openSync && <Button onClick={openSync}>Sync bets</Button>}</div>
    <div aria-hidden className="gutter -mx-[clamp(20px,4vw,72px)] overflow-hidden border-t-[3px] border-action pt-[1.5vw]"><p className="drift disp pb-[0.2em] text-[17.4vw] whitespace-nowrap text-ink">{APP}</p></div></section>;
}
