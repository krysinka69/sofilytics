"use client";
import { FileUp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FIELDS, type Field as Name, type Mapping, type ParsedBet, type RowError } from "@/lib/import/map";
import { toCsv } from "@/lib/import/csv";
import { api, useOptions, useRefresh } from "./api";
import { count, STATUS_LABEL, useFormat } from "./format";
import { Select } from "./menus";
import { Button, Check, cx, Field, Loading, PageActions, Panel, useAction } from "./ui";

interface Inspect { delimiter: string; header: string[]; sample: string[][]; rows: number; mapping: Mapping; betAnalytix: boolean }
interface Preview { total: number; fresh: number; duplicates: number; errorCount: number; errors: RowError[]; rows: (ParsedBet & { state: "new" | "duplicate" })[] }
interface Done { imported: number; skipped: number; errorCount: number; errors: RowError[] }

export function ImportPage() {
  const options = useOptions(), f = useFormat(), refresh = useRefresh(), [act, busy] = useAction();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null), [info, setInfo] = useState<Inspect | null>(null), [mapping, setMapping] = useState<Mapping>({}), [dateOrder, setDateOrder] = useState<"dmy" | "mdy">("dmy");
  const [preview, setPreview] = useState<Preview | null>(null), [done, setDone] = useState<Done | null>(null), [withDuplicates, setWith] = useState(false), [bankroll, setBankroll] = useState(""), [over, setOver] = useState(false);
  if (!options) return <Loading />;
  const rolls = options.bankrolls.filter((b) => !b.archived && !b.isDemo), roll = bankroll || String(rolls.find((b) => b.id === options.settings.defaultBankrollId)?.id ?? rolls[0]?.id ?? "");
  const reset = () => { setFile(null); setInfo(null); setPreview(null); setDone(null); setWith(false); };
  const body = (action: string, m = mapping, order = dateOrder) => ({ action, text: file!.text, delimiter: info!.delimiter, mapping: m, dateOrder: order });
  const open = (picked: File | undefined) => picked && act(async () => {
    const buffer = await picked.arrayBuffer();
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buffer); } catch { text = new TextDecoder("windows-1250").decode(buffer); } // Czech Excel's default
    const i = await api<Inspect>("/api/import", "POST", { action: "inspect", text });
    reset(); setFile({ name: picked.name, text }); setInfo(i); setMapping(i.mapping);
  });
  const errorsFile = (errors: RowError[]) => { const a = document.createElement("a"), url = URL.createObjectURL(new Blob([toCsv([["Line", "Problem", "Row"], ...errors.map((e) => [e.line, e.message, e.raw])])], { type: "text/csv" })); a.href = url; a.download = "import-problems.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); };
  const problems = (errors: RowError[], n: number) => n > 0 && <Panel flush title={`${count(n)} rows with problems`} note="These rows are not imported. Fix them in the file and import it again; rows you already have are recognised." actions={<Button onClick={() => errorsFile(errors)}>Download list</Button>}><ul className="scroll-thin max-h-64 divide-y divide-line overflow-y-auto border-t border-line text-sm">{errors.map((e, i) => <li key={i} className="px-4 py-2"><b className="font-semibold">Line {e.line}</b> {e.message}<span className="block truncate text-xs text-faint">{e.raw}</span></li>)}</ul></Panel>;
  return <>
    <PageActions>{file && <Button onClick={reset}>Choose another file</Button>}</PageActions>
    {!file && <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]); }} className={cx("grid min-h-[56vh] cursor-pointer place-content-center justify-items-center gap-4 border border-dashed bg-panel p-6 text-center transition-colors focus-within:outline-2 focus-within:outline-accent", over ? "border-action bg-action/10" : "border-field hover:border-ink")}>
      <FileUp size={30} className="text-action" /><span className="disp text-[clamp(22px,3.4vw,48px)]">{busy ? "Reading the file" : "Drop a CSV file here"}</span><span className="text-base link">or choose one from this computer</span><span className="max-w-md text-sm text-dim">Bet-Analytix exports are recognised, accumulators included. For other trackers and spreadsheets you match the columns next. In Excel, use Save As and pick CSV.</span><input type="file" accept=".csv,.txt,.tsv,text/csv" className="sr-only" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} /></label>}
    {file && info && !done && <Panel title="Match the columns" note={`${file.name}, ${count(info.rows)} rows${info.betAnalytix ? ", Bet-Analytix format" : ""}`} actions={<Button variant="primary" busy={busy} onClick={() => act(async () => setPreview(await api<Preview>("/api/import", "POST", body("preview"))))}>{preview ? "Check again" : "Check rows"}</Button>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">{FIELDS.map(([k, label, required]) => <Field key={k} label={label + (required ? " *" : "")} hint={mapping[k] !== undefined ? <span className="block truncate">{info.sample.map((r) => r[mapping[k]!]).find(Boolean) ?? "empty in the first rows"}</span> : undefined}>
        <Select value={String(mapping[k as Name] ?? "")} options={[["", "Not in the file"], ...info.header.map((h, i) => [String(i), h || `Column ${i + 1}`] as const)]} onChange={(v) => { const next = { ...mapping }; if (v === "") delete next[k]; else next[k] = Number(v); setMapping(next); setPreview(null); }} /></Field>)}
        <Field label="Dates like 03/04/2026 mean"><Select value={dateOrder} options={[["dmy", "3 April"], ["mdy", "March 4"]]} onChange={(v) => { setDateOrder(v as "dmy"); setPreview(null); }} /></Field></div></Panel>}
    {preview && !done && <>
      <Panel flush title={`${count(preview.fresh)} new bets`} note={[preview.duplicates && `${count(preview.duplicates)} already in the tracker`, preview.errorCount && `${count(preview.errorCount)} rows with problems`].filter(Boolean).join(", ") || "No duplicates or problems found"}
        actions={<div className="flex flex-wrap items-center gap-3">{preview.duplicates > 0 && <Check label="Import duplicates too" checked={withDuplicates} onChange={(e) => setWith(e.target.checked)} />}<Select look="button" align="right" aria-label="Bankroll" value={roll} options={rolls.map((b) => [String(b.id), `${b.name} (${b.currency})`])} onChange={setBankroll} />
          <Button variant="primary" busy={busy} disabled={!(preview.fresh + (withDuplicates ? preview.duplicates : 0))} onClick={() => act(async () => { setDone(await api<Done>("/api/import", "POST", { ...body("commit"), bankrollId: Number(roll), withDuplicates })); await refresh(); })}>Import {count(preview.fresh + (withDuplicates ? preview.duplicates : 0))} bets</Button></div>}>
        <div className="scroll-thin max-h-[420px] overflow-auto border-t border-line"><table className="w-full text-sm"><thead className="sticky top-0 bg-bg text-left text-xs text-dim"><tr>{["Line", "Placed", "Event", "Selection", "Bookmaker", "Odds", "Stake", "Result", ""].map((h, i) => <th key={i} className="h-8 px-3 font-semibold">{h}</th>)}</tr></thead><tbody>{preview.rows.map((r) => <tr key={r.line} className={cx("border-t border-line", r.state === "duplicate" && "text-faint")}><td className="px-3 py-1.5">{r.line}</td><td className="px-3 whitespace-nowrap">{f.dateTime(r.placedAt)}</td><td className="max-w-72 truncate px-3">{r.legs.length ? r.legs.map((l) => l.event).join(" + ") : r.event}</td><td className="max-w-48 truncate px-3">{r.selection}</td><td className="px-3">{r.bookmaker}</td><td className="px-3 text-right">{f.odds(r.odds)}</td><td className="px-3 text-right">{f.amount(r.stake)}</td><td className="px-3 whitespace-nowrap">{STATUS_LABEL[r.status]}</td><td className="px-3 text-xs whitespace-nowrap">{r.state === "duplicate" ? "Already here" : ""}</td></tr>)}</tbody></table></div>
        {preview.total > preview.rows.length && <p className="border-t border-line px-4 py-2 text-xs text-faint">The first {preview.rows.length} of {count(preview.total)} bets are shown. All of them were checked.</p>}</Panel>
      {problems(preview.errors, preview.errorCount)}</>}
    {done && <><Panel title={`${count(done.imported)} bets imported`} note={done.skipped ? `${count(done.skipped)} were already here and were left alone` : undefined}><div className="flex gap-2"><Link href="/bets" className="caps inline-flex h-11 items-center bg-action px-6 text-white hover:bg-action-active max-sm:h-12">See your bets</Link><Button onClick={reset}>Import another file</Button></div></Panel>{problems(done.errors, done.errorCount)}</>}
  </>;
}
