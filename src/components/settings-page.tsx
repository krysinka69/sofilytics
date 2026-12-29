"use client";
import { X } from "lucide-react";
import { useState } from "react";
import { columnsFor, COLUMNS, CURRENCIES, DATE_FORMATS, type Settings } from "@/lib/settings";
import { api, download, useApi, useOptions, useRefresh } from "./api";
import { useFormat } from "./format";
import { Select } from "./menus";
import { Button, Field, Input, Loading, Num, Panel, useAction } from "./ui";

const ZONES = ["Europe/Prague", "Europe/London", "Europe/Lisbon", "Europe/Kyiv", "Europe/Istanbul", "UTC", "America/New_York", "America/Los_Angeles", "America/Sao_Paulo", "Asia/Ho_Chi_Minh", "Asia/Bangkok", "Asia/Tokyo", "Australia/Sydney"];
export function SettingsPage() {
  const options = useOptions(), refresh = useRefresh(), [act, busy] = useAction();
  if (!options) return <><Loading /></>;
  const s = options.settings;
  const save = (change: Partial<Settings>) => act(async () => { const next = await api<Settings>("/api/settings", "PUT", change); document.documentElement.dataset.theme = next.theme; await refresh(); }, "Saved");
  const choose = <K extends keyof Settings>(key: K, label: string, choices: readonly (readonly [string, string])[], read: (v: string) => Settings[K] = (v) => v as Settings[K]) => <div className="flex items-center justify-between gap-6 border-b border-line last:border-0"><span className="text-base">{label}</span><Select look="plain" align="right" aria-label={label} value={String(s[key] ?? "")} options={choices} disabled={busy} onChange={(v) => save({ [key]: read(v) } as Partial<Settings>)} /></div>;
  const id = (v: string) => (v ? Number(v) : null), others = CURRENCIES.filter((c) => c !== "CZK");
  return <><div className="grid items-start gap-x-[clamp(32px,6vw,110px)] gap-y-14 lg:grid-cols-2">
    <Panel title="Display"><div className="-mt-2 border-t border-line">
      {choose("theme", "Theme", [["light", "Light"], ["dark", "Dark"]])}{choose("currency", "Reporting currency", CURRENCIES.map((c) => [c, c]))}{choose("oddsFormat", "Odds", [["decimal", "Decimal (2.50)"], ["fractional", "Fractional (3/2)"], ["american", "American (+150)"]])}
      {choose("dateFormat", "Dates", DATE_FORMATS.map((d) => [d, d]))}{choose("timezone", "Timezone", [...new Set([s.timezone, ...ZONES])].map((z) => [z, z.replace("_", " ")]))}{choose("pageSize", "Bets per page", [25, 50, 100, 200].map((n) => [String(n), String(n)]), (v) => Number(v) as Settings["pageSize"])}</div></Panel>
    <Panel title="New bets start with"><div className="-mt-2 border-t border-line">{choose("defaultBookmakerId", "Bookmaker", [["", "None"], ...options.bookmakers.map((b) => [String(b.id), b.name] as const)], id)}{choose("defaultBankrollId", "Bankroll", options.bankrolls.filter((b) => !b.archived).map((b) => [String(b.id), b.name] as const), id)}</div></Panel>
    <Panel title="Your goal" note="ROI is your profit out of everything you staked. The charts in Analytics draw it as a line."><div className="max-w-52"><Field label="ROI to aim for (%)" hint="Empty for no goal"><Num key={s.roiGoal} defaultValue={s.roiGoal ?? ""} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onBlur={(e) => { const v = e.target.value.trim().replace(",", "."), n = v ? Number(v) : null; if (n === s.roiGoal) return; if (n !== null && !(n >= 0.1 && n <= 100)) { e.target.value = String(s.roiGoal ?? ""); return; } void save({ roiGoal: n }); }} /></Field></div></Panel>
    <Panel title="Exchange rates" note={`CZK for one unit.${s.fxUpdated ? ` Czech National Bank, ${s.fxUpdated}.` : ""} One rate is used for all dates.`} actions={<Button busy={busy} onClick={() => act(async () => { await api("/api/fx", "POST"); await refresh(); }, "Rates updated")}>Load today&apos;s rates</Button>}><div className="grid grid-cols-3 gap-3">{others.map((c) => <Field key={c + (s.fxRates[c] ?? "")} label={c}><Num defaultValue={s.fxRates[c] ?? ""} placeholder="Not set" onBlur={(e) => { const v = e.target.value.trim().replace(",", "."); if (v === (s.fxRates[c] ?? "")) return; const next = { ...s.fxRates }; if (v) next[c] = v; else delete next[c]; void save({ fxRates: next, fxUpdated: null }); }} /></Field>)}</div></Panel>
    <Panel title="Table columns" note="Shown on the Bets page"><div className="flex flex-wrap gap-1.5">{columnsFor(options.priced).map(([k, l]) => { const on = s.columns.includes(k); return <button key={k} type="button" aria-pressed={on} disabled={busy || (on && s.columns.length === 1)} onClick={() => save({ columns: on ? s.columns.filter((c) => c !== k) : COLUMNS.map((c) => c[0]).filter((c) => c === k || s.columns.includes(c)) })} className={`h-9 border px-3 text-sm ${on ? "border-ink bg-ink text-bg" : "border-line text-dim hover:border-field hover:text-ink"}`}>{l}</button>; })}</div></Panel>
    <List title="Sports" values={s.sports} onSave={(sports) => save({ sports })} /><List title="Competitions" values={s.competitions} onSave={(competitions) => save({ competitions })} /><List title="Categories" values={s.categories} onSave={(categories) => save({ categories })} /><List title="Tipsters" values={s.tipsters} onSave={(tipsters) => save({ tipsters })} />
    <List title="Tags" note="Removing a tag takes it off every bet" values={options.tags} onAdd={(name) => act(async () => { await api("/api/tags", "POST", { name }); await refresh(); })} onRemove={(name) => act(async () => { await api(`/api/tags?name=${encodeURIComponent(name)}`, "DELETE"); await refresh(); }, "Tag removed")} />
    {options.isOwner && <OnlineCopy />}
    <Panel title="Your data" note="Everything is in one file on this computer, data/tracker.db"><div className="flex flex-wrap gap-2">{options.isOwner && <Button busy={busy} onClick={() => act(() => download("/api/backup"))}>Download a backup</Button>}
      {options.demo ? <Button busy={busy} onClick={() => act(async () => { await api("/api/demo", "DELETE"); await refresh(); }, "Demo data removed")}>Remove demo data</Button> : <Button busy={busy} onClick={() => act(async () => { await api("/api/demo", "POST"); await refresh(); }, "Demo data loaded")}>Load demo data</Button>}</div></Panel>
  </div></>;
}
interface Online { url: string; at: number; busy: boolean; waiting: boolean; error: string | null }
/** The view-only copy on Cloudflare Pages. It follows every change here by itself. */
function OnlineCopy() {
  const { data, mutate } = useApi<{ online: Online | null }>("/api/online", 4000), [act, busy] = useAction(), f = useFormat(), o = data?.online;
  if (!data) return null;
  if (!o) return <Panel title="Online copy" note="A view-only version for your phone or another computer, free on Cloudflare Pages"><p className="text-sm text-dim">Not set up. Run <code className="bg-raised px-1.5 py-0.5">npm run online</code> once in Terminal, in the project folder.</p></Panel>;
  return <Panel title="Online copy" note="View-only. It follows every change here by itself, usually within a minute and at most ten."><p className="text-base"><a href={o.url} target="_blank" rel="noreferrer" className="link">{o.url.replace("https://", "")}</a></p>
    <p className="mt-2 text-sm text-dim" aria-live="polite">{o.busy ? "Uploading now" : `Updated ${f.dateTime(o.at)}${o.waiting && !o.error ? ". New changes go up soon" : ""}`}</p>{o.error && !o.busy && <p role="alert" className="mt-2 text-sm text-neg">{o.error}</p>}
    <Button className="mt-4" busy={busy || o.busy} onClick={() => act(async () => { await api("/api/online", "POST"); await mutate(); })}>Update now</Button></Panel>;
}
function List({ title, note = "Suggested when you add a bet", values, onSave, onAdd, onRemove }: { title: string; note?: string; values: string[]; onSave?: (v: string[]) => void; onAdd?: (v: string) => void; onRemove?: (v: string) => void }) {
  const [text, setText] = useState("");
  return <Panel title={title} note={note}><form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (!v || values.some((x) => x.toLowerCase() === v.toLowerCase())) return; if (onAdd) onAdd(v); else onSave?.([...values, v]); setText(""); }}><Input aria-label={`Add to ${title.toLowerCase()}`} value={text} maxLength={60} onChange={(e) => setText(e.target.value)} /><Button type="submit" disabled={!text.trim()}>Add</Button></form>
    <ul className="flex flex-wrap gap-1.5">{values.map((v) => <li key={v} className="flex h-9 items-center bg-raised pl-3 text-sm">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => (onRemove ? onRemove(v) : onSave?.(values.filter((x) => x !== v)))} className="grid size-9 place-items-center text-faint hover:text-neg"><X size={12} /></button></li>)}{!values.length && <li className="text-sm text-faint">None added</li>}</ul></Panel>;
}
