"use client";
import { ArrowDown, ArrowUp, ChevronDown, Columns3, Copy, Download, Pencil, Search, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Metrics } from "@/lib/engine/metrics";
import type { BetView, Target } from "@/lib/server/bets";
import { type Status } from "@/lib/engine/settle";
import { VIEW_ONLY } from "@/lib/brand";
import { COLUMNS, columnsFor, type ColumnKey } from "@/lib/settings";
import { api, download, useApi, useOptions, useRefresh, type Options } from "./api";
import { FilterBar, useFilter } from "./filters";
import { count, percent, STATUS_LABEL, tone, TYPE_LABEL, useFormat, type Format, unit } from "./format";
import { CountUp } from "./motion";
import { useShell } from "./shell";
import { BetTags, betNote, RESULT_LINE, STATUS_CHOICES, StatusText } from "./status";
import { Menu, ROW, Select, Suggest } from "./menus";
import { Button, Confirm, cx, Dialog, Empty, Field, Figure, Input, Loading, Num, PageActions, useAction } from "./ui";

interface Page { total: number; page: number; size: number; bets: BetView[] }
const RIGHT = new Set<ColumnKey>(["odds", "stake", "payout", "profit", "closing_odds", "clv", "ev", "potential_payout", "id"]);
const LABEL = Object.fromEntries(COLUMNS) as Record<ColumnKey, string>;

export function BetsPage() {
  const { filter, query, set } = useFilter(), options = useOptions(), refresh = useRefresh(), [act, busy] = useAction(), { editBet, openSync } = useShell(), f = useFormat();
  const [sort, setSort] = useState<{ key: ColumnKey; dir: "asc" | "desc" }>({ key: "placed_at", dir: "desc" }), [at, setAt] = useState({ query, page: 1 });
  const [picked, setPicked] = useState<Set<number>>(new Set()), [everything, setEverything] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "delete" | "edit" | { delete: BetView } | { cash: BetView }>(null);
  const page = at.query === query ? at.page : 1; // a new filter starts at the first page
  const { data, error, mutate } = useApi<Page>(options ? `/api/bets?${query}&sort=${sort.key}&dir=${sort.dir}&page=${page}&size=${options.settings.pageSize}` : null);
  if (!options || !data) return <><Loading error={error} retry={() => mutate()} /></>;
  const all = everything === query, offered = columnsFor(options.priced).filter(([k]) => !VIEW_ONLY || k !== "notes"), kept = options.settings.columns.filter((k) => offered.some((c) => c[0] === k)), columns: ColumnKey[] = kept.length ? kept : ["event"], chosen = all ? data.total : picked.size;
  const target: Target = all ? { all: true, query } : { ids: [...picked] };
  const clear = () => { setPicked(new Set()); setEverything(null); };
  const onPage = data.bets.length > 0 && data.bets.every((b) => all || picked.has(b.id));
  const settle = (b: BetView, status: Status) => status === "cashed_out" ? setDialog({ cash: b }) : void act(async () => { const saved = await api<BetView>(`/api/bets/${b.id}`, "POST", { action: "settle", status }); await refresh(); return saved; }, (saved) => betNote(saved, f));
  const exportAs = (format: "csv" | "xlsx") => act(() => download("/api/export", { format, target: chosen ? target : { all: true, query } }));
  const setColumns = (next: ColumnKey[]) => act(async () => { await api("/api/settings", "PUT", { columns: COLUMNS.map((c) => c[0]).filter((k) => next.includes(k)) }); await refresh(); });
  const byDay = sort.key === "placed_at";
  // Text after a column of figures would otherwise start right where the figures end.
  const apart = (i: number) => i > 0 && RIGHT.has(columns[i - 1]) && !RIGHT.has(columns[i]) && "!pl-5 lg:!pl-8 xl:!pl-10";
  const last = Math.max(1, Math.ceil(data.total / data.size));
  return <>
    <PageActions>{!VIEW_ONLY && <><Link href="/bets/import" className="caps inline-flex h-11 items-center gap-2 border border-field px-5 hover:border-ink hover:bg-ink hover:text-bg max-sm:h-12"><Upload size={14} />Import</Link>
      <Menu align="right" label={<><Download size={14} />Export{chosen ? ` ${count(chosen)}` : ""}</>}>{(close) => ([["csv", "CSV file"], ["xlsx", "Excel workbook"]] as const).map(([k, l]) => <button key={k} type="button" className={ROW} onClick={() => { close(); void exportAs(k); }}>{l}<span className="ml-2 text-xs text-faint">{chosen ? "selected bets" : "all matching"}</span></button>)}</Menu></>}
      <div className="hidden md:block"><Menu align="right" label={<><Columns3 size={14} />Columns</>}>{() => offered.map(([k, l]) => <label key={k} className={ROW}><input type="checkbox" checked={columns.includes(k)} disabled={busy || (columns.length === 1 && columns.includes(k))} onChange={(e) => setColumns(e.target.checked ? [...options.settings.columns, k] : options.settings.columns.filter((c) => c !== k))} />{l}</label>)}</Menu></div></PageActions>
    <Tally query={query} />
    <FilterBar><SearchBox value={filter.q ?? ""} onChange={(q) => set({ q: q || undefined })} /></FilterBar>
    {chosen > 0 && <div className="arrive sticky top-18 z-20 flex flex-wrap items-center gap-2 border-l-[3px] border-action bg-raised px-4 py-2 text-sm"><b className="font-semibold">{count(chosen)} selected</b>
      {!all && onPage && data.total > picked.size && <button type="button" className="link" onClick={() => setEverything(query)}>Select all {count(data.total)}</button>}
      <span className="flex-1" /><Button onClick={() => setDialog("edit")}><Pencil size={14} />Edit</Button><Button variant="danger" onClick={() => setDialog("delete")}><Trash2 size={14} />Delete</Button><Button variant="ghost" onClick={clear}>Clear</Button></div>}
    <div>
      {!data.total ? <Empty title={options.betCount ? "No bets match" : "No bets yet"}>{options.betCount ? "Change the search or reset the filters." : (openSync ? "Add one, import a file or sync your bookmakers." : "Add one or import a file.")}</Empty> : <>
        <div className="scroll-thin relative overflow-x-auto max-md:hidden"><table className="w-full text-[15px] xl:text-base"><thead><tr className="border-b border-field text-left text-[13px] text-dim">
          <th className={VIEW_ONLY ? "w-3" : "w-9 pl-2"}>{!VIEW_ONLY && <input type="checkbox" aria-label="Select this page" checked={onPage} onChange={(e) => { const s = new Set(all ? [] : picked); data.bets.forEach((b) => (e.target.checked ? s.add(b.id) : s.delete(b.id))); setEverything(null); setPicked(s); }} />}</th>
          {columns.map((k, i) => <th key={k} className={cx("p-0 font-medium", apart(i))} aria-sort={sort.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}><button type="button" onClick={() => { setSort({ key: k, dir: sort.key === k && sort.dir === "desc" ? "asc" : "desc" }); setAt({ query, page: 1 }); }} className={cx("flex h-11 w-full items-center gap-1 px-2 whitespace-nowrap hover:text-ink xl:px-3", apart(i) && "!pl-0", RIGHT.has(k) && "justify-end", sort.key === k && "text-ink")}>{LABEL[k]}{sort.key === k && (sort.dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button></th>)}<th className="w-0"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody key={`${query}|${data.page}|${sort.key}|${sort.dir}`}>{data.bets.map((b, i) => <Fragment key={b.id}>{byDay && (i === 0 || f.date(data.bets[i - 1].placedAt) !== f.date(b.placedAt)) && <tr><td colSpan={columns.length + 2} className="pt-12 pb-4 pl-2"><span className="disp text-xl">{f.date(b.placedAt)}</span><span className="ml-3 text-[15px] text-faint">{weekday(f.input(b.placedAt))}</span></td></tr>}
            <tr style={{ "--wait": `${Math.min(i, 16) * 28}ms`, "--mark": RESULT_LINE[b.status] } as CSSProperties} className={cx("arrive group border-t border-line transition-colors hover:bg-raised/60", (all || picked.has(b.id)) && "bg-raised")}>
            <td className="relative pl-2 before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:origin-bottom before:scale-y-0 before:bg-(--mark) before:transition-transform before:duration-300 before:ease-drive group-hover:before:scale-y-100">{!VIEW_ONLY && <input type="checkbox" aria-label={`Select ${b.event}`} checked={all || picked.has(b.id)} onChange={(e) => { const s = new Set(all ? data.bets.map((x) => x.id) : picked); if (e.target.checked) s.add(b.id); else s.delete(b.id); setEverything(null); setPicked(s); }} />}</td>
            {columns.map((k, i) => <td key={k} className={cx("h-16 px-2 xl:px-3", RIGHT.has(k) && "figure text-right whitespace-nowrap", apart(i))}>{k === "status" ? <ResultCell bet={b} onChange={(s) => settle(b, s)} /> : k === "placed_at" && byDay ? <span className="figure text-dim">{clock(b, f)}</span> : k === "event" && !b.legs.length && !VIEW_ONLY ? <button type="button" className="block w-full text-left" title="Open this bet" onClick={() => editBet(b)}>{cell(k, b, f, columns)}</button> : cell(k, b, f, columns)}</td>)}
            <td className={VIEW_ONLY ? "w-2" : "sticky right-0 p-0 lg:w-30 lg:min-w-30"}>{!VIEW_ONLY && <div className="absolute top-1/2 right-1 flex -translate-y-1/2 border border-line bg-raised opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
              <Icon label={`Edit ${b.event}`} onClick={() => editBet(b)}><Pencil size={14} /></Icon><Icon label={`Duplicate ${b.event}`} onClick={() => act(async () => { await api(`/api/bets/${b.id}`, "POST", { action: "duplicate" }); await refresh(); }, "Copied as a new pending bet")}><Copy size={14} /></Icon><Icon label={`Delete ${b.event}`} onClick={() => setDialog({ delete: b })}><Trash2 size={14} /></Icon></div>}</td></tr></Fragment>)}</tbody></table></div>
        <ul className="divide-y divide-line md:hidden">{data.bets.map((b) => <li key={b.id} className="flex items-start gap-3 py-4">{!VIEW_ONLY && <input type="checkbox" className="mt-1" aria-label={`Select ${b.event}`} checked={all || picked.has(b.id)} onChange={(e) => { const s = new Set(all ? data.bets.map((x) => x.id) : picked); if (e.target.checked) s.add(b.id); else s.delete(b.id); setEverything(null); setPicked(s); }} />}
          <button type="button" disabled={VIEW_ONLY} className="min-w-0 flex-1 text-left disabled:cursor-default" onClick={() => editBet(b)}><span className="flex items-center gap-2"><span className="truncate text-base font-medium [font-stretch:110%]">{b.event}</span><BetTags bet={b} /></span><span className="block truncate text-[13px] text-dim">{[b.selection, b.market].filter(Boolean).join(", ") || `${b.legs.length} selections`}</span><span className="mt-1.5 flex flex-wrap gap-x-3 text-[13px] text-dim"><span>{f.dateTime(b.placedAt)}</span><span>{b.bookmaker}</span><span>{f.odds(b.odds)} × {f.amount(b.stake)}</span></span></button>
          <div className="shrink-0 text-right text-sm"><Figure className={cx("block text-[17px]", tone(b.profit))}>{f.amount(b.profit, true)}</Figure><ResultCell bet={b} onChange={(s) => settle(b, s)} /></div></li>)}</ul>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-field pt-5 text-sm text-dim"><span>{count((data.page - 1) * data.size + 1)}–{count(Math.min(data.total, data.page * data.size))} of {count(data.total)}</span>
          <div className="flex items-center gap-2"><Button disabled={data.page <= 1} onClick={() => setAt({ query, page: data.page - 1 })}>Previous</Button><span>Page {data.page} of {last}</span><Button disabled={data.page >= last} onClick={() => setAt({ query, page: data.page + 1 })}>Next</Button></div></div></>}
    </div>
    {dialog === "delete" && <Confirm title={`Delete ${count(chosen)} bets?`} action={`Delete ${count(chosen)} bets`} busy={busy} onClose={() => setDialog(null)} onConfirm={() => act(async () => { await api("/api/bets/bulk", "POST", { action: "delete", target }); clear(); setDialog(null); await refresh(); }, "Bets deleted")}>They are removed from every statistic. This can&apos;t be undone, so export them first if you may want them back.</Confirm>}
    {dialog && typeof dialog === "object" && "delete" in dialog && <Confirm title="Delete this bet?" action="Delete bet" busy={busy} onClose={() => setDialog(null)} onConfirm={() => act(async () => { await api(`/api/bets/${dialog.delete.id}`, "DELETE"); setPicked((p) => { const s = new Set(p); s.delete(dialog.delete.id); return s; }); setDialog(null); await refresh(); }, "Bet deleted")}>{dialog.delete.event}, {f.odds(dialog.delete.odds)} × {f.money(dialog.delete.stake, false, dialog.delete.currency)}. This can&apos;t be undone.</Confirm>}
    {dialog && typeof dialog === "object" && "cash" in dialog && <CashOut bet={dialog.cash} onClose={() => setDialog(null)} onSave={(cashout) => act(async () => { const saved = await api<BetView>(`/api/bets/${dialog.cash.id}`, "POST", { action: "settle", status: "cashed_out", cashout }); setDialog(null); await refresh(); return saved; }, (saved) => betNote(saved, f))} />}
    {dialog === "edit" && <BulkEdit n={chosen} options={options} busy={busy} onClose={() => setDialog(null)} onSave={(change) => act(async () => { await api("/api/bets/bulk", "POST", { action: "update", target, change }); setDialog(null); clear(); await refresh(); }, () => ({ text: change.status ? `${count(chosen)} bets set to ${STATUS_LABEL[change.status as Status].toLowerCase()}` : `${count(chosen)} bets updated`, tone: change.status === "won" || change.status === "half_won" ? "win" : change.status === "lost" || change.status === "half_lost" ? "loss" : "plain" }))} />}
  </>;
}
const weekday = (local: string) => new Date(local.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
/** What the bets matching the current filters add up to. */
function Tally({ query }: { query: string }) {
  const f = useFormat(), { data } = useApi<{ metrics: Metrics }>(`/api/breakdown?${query}&dim=type`), m = data?.metrics;
  const cells: [string, number | null | undefined, (v: number | null | undefined) => string, string?][] = [["Bets", m?.bets, (v) => count(Math.round(v ?? 0))], ["Staked", m?.turnover, (v) => f.whole(v)], ["Profit", m?.netProfit, (v) => f.whole(v, true), tone(m?.netProfit)], ["ROI", m?.yield, (v) => percent(v, true, 2), tone(m?.yield)]];
  return <dl className="grid min-h-[76px] grid-cols-2 gap-x-8 gap-y-5 border-t border-line pt-5 md:grid-cols-4">{m && cells.map(([k, v, show, c]) => <div key={k} className="min-w-0"><dt className="text-sm text-dim">{k}</dt><dd className={cx("disp mt-2 truncate pb-1 text-[clamp(22px,2.6vw,42px)]", c)}><CountUp value={v} show={show} /></dd></div>)}</dl>;
}
const Icon = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => <button type="button" aria-label={label} title={label.split(" ")[0]} onClick={onClick} className="grid size-9 place-items-center text-dim hover:bg-action hover:text-white">{children}</button>;

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [seen, setSeen] = useState(value);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (value !== seen) { setSeen(value); if (value !== text.trim()) setText(value); } // changed from outside, e.g. by Reset
  return <div className="relative min-w-48 flex-1 sm:max-w-xs"><Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" /><Input type="search" aria-label="Search bets" placeholder={VIEW_ONLY ? "Search team or pick" : "Search team, pick or ticket ID"} className="pl-8" value={text}
    onChange={(e) => { const v = e.target.value; setText(v); clearTimeout(timer.current); timer.current = setTimeout(() => onChange(v.trim()), 400); }} /></div>;
}
function ResultCell({ bet, onChange }: { bet: BetView; onChange: (s: Status) => void }) {
  if (VIEW_ONLY) return <StatusText status={bet.status} />;
  return <Select look="bare" aria-label={`Result of ${bet.event}`} value={bet.status} options={STATUS_CHOICES} onChange={(v) => onChange(v as Status)}><StatusText status={bet.status} /></Select>;
}
/** A file with dates only gives midnight, which is not when the bet was placed. */
function clock(b: BetView, f: Format): string {
  const time = f.input(b.placedAt).slice(11);
  return b.source === "csv" && time === "00:00" ? "" : time;
}
function cell(k: ColumnKey, b: BetView, f: Format, columns: ColumnKey[]): ReactNode {
  const text = (v: string | null, width = "max-w-44") => v ? <span className={cx("block truncate", width)} title={v}>{v}</span> : <span className="text-faint">–</span>;
  const foreign = b.currency !== f.currency ? ` ${unit(b.currency)}` : "";
  const under = [!columns.includes("selection") && b.selection, !columns.includes("market") && b.market].filter(Boolean).join(", "); // not lost when their columns are off
  switch (k) {
    case "placed_at": return <span className="whitespace-nowrap text-dim">{clock(b, f) ? f.dateTime(b.placedAt) : f.date(b.placedAt)}</span>;
    case "event": return b.legs.length ? <details className="group/legs max-w-40 lg:max-w-64 xl:max-w-96 min-[1400px]:max-w-[30rem] py-1"><summary className="list-none [&::-webkit-details-marker]:hidden" title={b.event}><span className="flex items-center gap-2"><span className="truncate text-base font-medium [font-stretch:112%]">{b.event}</span><BetTags bet={b} /></span><span className="mt-0.5 flex items-center gap-1 text-[13px] whitespace-nowrap text-dim">{TYPE_LABEL[b.type]}, {b.legs.length} picks<ChevronDown size={13} className="transition-transform duration-300 ease-drive group-open/legs:rotate-180" /></span></summary><ul className="my-1.5 space-y-1 text-[13px] text-dim">{b.legs.map((l, i) => <li key={i} className="flex gap-2"><StatusText status={l.status} /><span className="truncate">{l.event}{l.selection && `: ${l.selection}`}</span>{l.odds > 10_000 && <span>{f.odds(l.odds)}</span>}</li>)}</ul></details>
      : <div className="py-1"><span className="flex max-w-40 lg:max-w-64 xl:max-w-96 min-[1400px]:max-w-[30rem] items-center gap-2"><span className="truncate text-base font-medium [font-stretch:112%]" title={b.event}>{b.event}</span><BetTags bet={b} /></span>{under && <span className="mt-0.5 block max-w-40 lg:max-w-64 xl:max-w-96 min-[1400px]:max-w-[30rem] truncate text-[13px] text-dim" title={under}>{under}</span>}</div>;
    case "sport": return text(b.sport, "max-w-28"); case "competition": return text(b.competition); case "market": return text(b.market, "max-w-36"); case "selection": return text(b.selection, "max-w-56");
    case "bookmaker": return text(b.bookmaker, "max-w-28"); case "bankroll": return text(b.bankroll, "max-w-32"); case "tipster": return text(b.tipster); case "category": return text(b.category); case "country": return text(b.country); case "notes": return text(b.notes);
    case "tags": return b.tags.length ? text(b.tags.join(", ")) : <span className="text-faint">–</span>; case "type": return TYPE_LABEL[b.type]; case "live": return b.live ? "Live" : "Prematch"; case "id": return b.id;
    case "odds": return f.odds(b.odds); case "closing_odds": return f.odds(b.closingOdds); case "stake": return <Figure>{f.amount(b.stake) + foreign}</Figure>; case "payout": return <Figure>{f.amount(b.payout) + (b.payout === null ? "" : foreign)}</Figure>; case "potential_payout": return <Figure>{f.amount(b.potentialPayout) + foreign}</Figure>;
    case "profit": return <Figure className={cx("text-[18px]", tone(b.profit))}>{f.amount(b.profit, true) + (b.profit === null ? "" : foreign)}</Figure>;
    case "clv": return <span className={tone(b.clv)}>{percent(b.clv === null ? null : b.clv / 10_000, true)}</span>; case "ev": return <span className={tone(b.ev)}>{percent(b.ev === null ? null : b.ev / 10_000, true)}</span>;
    case "status": return null;
  }
}

function CashOut({ bet, onClose, onSave }: { bet: BetView; onClose: () => void; onSave: (v: string) => void }) {
  const [v, setV] = useState("");
  return <Dialog line={RESULT_LINE.cashed_out} title="Cash-out amount" onClose={onClose} footer={<Button variant="primary" disabled={!v.trim()} onClick={() => onSave(v)}>Save</Button>}><form onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v); }}><Field label={`What ${bet.bookmaker ?? "the bookmaker"} paid you (${unit(bet.currency)})`}><Num autoFocus value={v} onChange={(e) => setV(e.target.value)} /></Field></form></Dialog>;
}
const KEEP = ["", "Keep as it is"] as const;
function BulkEdit({ n, options, busy, onClose, onSave }: { n: number; options: Options; busy: boolean; onClose: () => void; onSave: (change: Record<string, unknown>) => void }) {
  const [c, setC] = useState<Record<string, unknown>>({}), put = (k: string, v: unknown) => setC((x) => { const next = { ...x }; if (v === undefined || v === "") delete next[k]; else next[k] = v; return next; });
  const suggest = (k: "sport" | "competition" | "country" | "market" | "tipster" | "category", label: string) => <Field label={label}><Suggest options={options[k]} placeholder="Keep as it is" value={String(c[k] ?? "")} onChange={(e) => put(k, e.target.value)} /></Field>;
  const tags = (v: string) => { const t = v.split(",").map((x) => x.trim()).filter(Boolean); return t.length ? t : undefined; };
  return <Dialog wide title={`Edit ${count(n)} bets`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} disabled={!Object.keys(c).length} onClick={() => onSave(c)}>Change {count(n)} bets</Button></>}>
    <p className="mb-3 text-sm text-dim">Only the fields you fill in change. Setting a result recalculates the payout from the odds.</p>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <Field label="Result"><Select value={String(c.status ?? "")} options={[KEEP, ...STATUS_CHOICES.filter((o) => o[0] !== "cashed_out")]} onChange={(v) => put("status", v)} /></Field>
      <Field label="Bookmaker"><Select value={String(c.bookmakerId ?? "")} options={[KEEP, ...options.bookmakers.map((b) => [String(b.id), b.name] as const)]} onChange={(v) => put("bookmakerId", v ? Number(v) : undefined)} /></Field>
      <Field label="Bankroll"><Select value={String(c.bankrollId ?? "")} options={[KEEP, ...options.bankrolls.map((b) => [String(b.id), `${b.name} (${b.currency})`] as const)]} onChange={(v) => put("bankrollId", v ? Number(v) : undefined)} /></Field>
      {suggest("sport", "Sport (singles)")}{suggest("competition", "Competition (singles)")}{suggest("country", "Country")}{suggest("market", "Market")}{suggest("tipster", "Tipster")}{suggest("category", "Category")}
      <Field label="Timing"><Select value={c.live === undefined ? "" : c.live ? "1" : "0"} options={[KEEP, ["1", "Live"], ["0", "Prematch"]]} onChange={(v) => put("live", v ? v === "1" : undefined)} /></Field>
      <Field label="Add tags"><Input placeholder="Separate with commas" onChange={(e) => put("addTags", tags(e.target.value))} /></Field><Field label="Remove tags"><Input placeholder="Separate with commas" onChange={(e) => put("removeTags", tags(e.target.value))} /></Field>
    </div></Dialog>;
}
