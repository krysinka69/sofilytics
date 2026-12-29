"use client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { VIEW_ONLY } from "@/lib/brand";
import { api, useApi, useRefresh } from "./api";
import { Compare } from "./charts";
import { count, percent, plain, tone, useFormat } from "./format";
import type { MetricRow } from "./metric-table";
import { CountUp, Reveal } from "./motion";
import { MissingRates } from "./overview";
import { Button, Confirm, cx, Dialog, Field, Input, Loading, PageActions, Panel, useAction } from "./ui";
import { Spark } from "./charts";

type Book = { id: number; name: string; metrics: MetricRow["metrics"]; series: { date: string; cumulative: number }[]; balance: number | null };
export function BookmakersPage() {
  const f = useFormat(), refresh = useRefresh(), [act, busy] = useAction(), { data, error, mutate } = useApi<{ currency: string; unconverted: string[]; bookmakers: Book[] }>("/api/bookmakers"), [dialog, setDialog] = useState<null | { edit?: Book } | { remove: Book }>(null);
  if (!data) return <><Loading error={error} retry={() => mutate()} /></>;
  const active = [...data.bookmakers].filter((b) => b.metrics.settled).sort((a, b) => b.metrics.netProfit - a.metrics.netProfit), idle = data.bookmakers.filter((b) => !b.metrics.settled), five = [...active].sort((a, b) => b.metrics.bets - a.metrics.bets).slice(0, 5);
  const tools = (b: Book) => !VIEW_ONLY && <span className="flex shrink-0"><button type="button" aria-label={`Rename ${b.name}`} title="Rename" onClick={() => setDialog({ edit: b })} className="grid size-10 place-items-center text-faint hover:text-ink"><Pencil size={15} /></button><button type="button" aria-label={`Remove ${b.name}`} title="Remove" onClick={() => setDialog({ remove: b })} className="grid size-10 place-items-center text-faint hover:text-neg"><Trash2 size={15} /></button></span>;
  const fact = (k: string, v: string, c = "", title?: string) => <span title={title}><span className="block text-[13px] text-faint">{k}</span><span className={cx("font-medium", c)}>{v}</span></span>;
  return <>{!VIEW_ONLY && <PageActions><Button onClick={() => setDialog({})}><Plus size={14} />Add bookmaker</Button></PageActions>}<MissingRates list={data.unconverted} />
    {active.length > 0 && <section aria-label="Standings"><p className="mb-8 max-w-2xl text-lg text-dim">The standings, by what each one has paid you overall.</p><ol className="[&:hover>li:not(:hover)]:opacity-45">{active.map((b, i) => <Reveal as="li" kind="rule" wait={i * 80} key={b.id} className="transition-opacity duration-300">
      <div className="flex items-start gap-4 py-7 sm:items-center sm:gap-7"><span className={cx("disp grid size-12 shrink-0 place-items-center text-xl sm:size-16 sm:text-[30px]", i ? "bg-raised text-dim" : "bg-action text-white")}>{i + 1}</span>
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]"><Link href={`/bets?bookmaker=${b.id}`} title={`See the bets at ${b.name}`} className="disp truncate pb-1 text-[clamp(24px,4.4vw,68px)] transition-transform duration-500 ease-drive [font-stretch:112%] hover:translate-x-2">{b.name}</Link>
          <span className="max-lg:hidden"><Spark points={b.series.map((p) => p.cumulative)} /></span><span className={cx("disp text-right text-[clamp(18px,2.5vw,38px)] whitespace-nowrap", tone(b.metrics.netProfit))}><CountUp value={b.metrics.netProfit} show={(v) => f.whole(v, true)} /></span>
          <span className="col-span-full grid grid-cols-3 gap-x-4 gap-y-3 text-sm sm:flex sm:flex-wrap sm:gap-x-7 lg:gap-x-10">{fact("Bets", count(b.metrics.bets))}{fact("Turnover", f.whole(b.metrics.turnover))}{fact("ROI", percent(b.metrics.yield, true), tone(b.metrics.yield))}{fact("Win rate", percent(b.metrics.winRate))}{fact("Avg odds", plain(b.metrics.avgOdds))}{!VIEW_ONLY && fact("In account", b.balance === null ? "Not set" : f.whole(b.balance), "", b.balance === null ? "Enter it under Bankrolls" : "Without open bets")}</span><span className="col-span-full -ml-3 sm:hidden">{tools(b)}</span></div>
        <span className="max-sm:hidden">{tools(b)}</span></div></Reveal>)}</ol></section>}
    {five.length > 1 && <Panel className="!mt-20" title="The race so far" note={active.length > 5 ? "Total profit at the five with the most bets" : "Total profit at each one"}><Reveal kind="wipe"><Compare height={420} series={five.map((b) => ({ name: b.name, points: b.series.map((p) => ({ date: p.date, value: p.cumulative })) }))} /></Reveal></Panel>}
    {idle.length > 0 && <Panel className={active.length ? "!mt-20" : ""} title="Without settled bets"><ul className="grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3">{idle.map((b) => <li key={b.id} className="flex items-center justify-between border-b border-line py-1.5"><span className="truncate">{b.name}</span>{tools(b)}</li>)}</ul></Panel>}
    {dialog && !("remove" in dialog) && <NameForm book={dialog.edit} onClose={() => setDialog(null)} />}
    {dialog && "remove" in dialog && <Confirm title={`Remove ${dialog.remove.name}?`} action="Remove bookmaker" busy={busy} onClose={() => setDialog(null)} onConfirm={() => act(async () => { await api(`/api/bookmakers?id=${dialog.remove.id}`, "DELETE"); setDialog(null); await refresh(); }, "Bookmaker removed")}>{dialog.remove.metrics.bets ? `Its ${count(dialog.remove.metrics.bets)} bets stay and keep counting, but without a bookmaker. A later sync of ${dialog.remove.name} would not recognise them and would add them again.` : "It has no bets."}</Confirm>}</>;
}
function NameForm({ book, onClose }: { book?: Book; onClose: () => void }) {
  const refresh = useRefresh(), [act, busy] = useAction(), [name, setName] = useState(book?.name ?? "");
  return <Dialog title={book ? "Rename bookmaker" : "Add bookmaker"} onClose={onClose} footer={<Button variant="primary" type="submit" form="book" busy={busy} disabled={!name.trim()}>{book ? "Save name" : "Add bookmaker"}</Button>}><form id="book" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api("/api/bookmakers", book ? "PUT" : "POST", book ? { id: book.id, name } : { name }); await refresh(); onClose(); }, book ? "Bookmaker renamed" : "Bookmaker added"); }}><Field label="Name" hint={book ? "Synced bookmakers are matched by name. Renaming one makes the next sync start a new entry." : undefined}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field></form></Dialog>;
}
