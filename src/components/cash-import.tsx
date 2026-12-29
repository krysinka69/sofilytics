"use client";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { COSTS } from "@/lib/import/cash";
import type { CashResult } from "@/lib/server/cash";
import { api, useOptions, useRefresh } from "./api";
import { count, tone, unit, useFormat } from "./format";
import { Select } from "./menus";
import { Button, Check, cx, Dialog, Field, Num, useAction } from "./ui";

interface Choices { payees: Record<string, string>; replace: number[] | null; inAccounts: string }
const TH = "h-9 pr-4 text-right font-medium first:text-left last:pr-0", TD = "py-2 pr-4 text-right whitespace-nowrap first:text-left last:pr-0";

/** Deposits and withdrawals from the budgeting app. Everything is worked out by the server and shown before anything is saved. */
export function CashImport({ rollId, onClose }: { rollId: number; onClose: () => void }) {
  const options = useOptions(), f = useFormat(), refresh = useRefresh(), [act, busy] = useAction();
  const [text, setText] = useState(""), [pasted, setPasted] = useState(""), [found, setFound] = useState<CashResult | null>(null), [c, setC] = useState<Choices>({ payees: {}, replace: null, inAccounts: "" });
  const roll = options?.bankrolls.find((b) => b.id === rollId), send = (action: "preview" | "commit", list: string, choices: Choices) => api<CashResult>("/api/import/cash", "POST", { action, text: list, bankrollId: rollId, ...choices });
  const read = (list: string) => act(async () => {
    let r = await send("preview", list, { payees: {}, replace: null, inAccounts: "" }), start: Choices = { payees: {}, replace: null, inAccounts: "" };
    // The balance shown until now is the best guess of what is really there, so the first import keeps it.
    if (r.firstTime) { start = { ...start, inAccounts: (r.before.available / 100).toFixed(2) }; r = await send("preview", list, start); }
    setText(list); setC(start); setFound(r);
  });
  // Not through act(): a button that goes busy between press and release would swallow the click.
  const turn = useRef(0), [problem, setProblem] = useState("");
  const change = (part: Partial<Choices>) => {
    const next = { ...c, ...part }, mine = ++turn.current;
    setC(next);
    send("preview", text, next).then((r) => { if (mine === turn.current) { setFound(r); setProblem(""); } }, (e: Error) => { if (mine === turn.current) setProblem(e.message); });
  };
  const open = (file: File | undefined) => file && void file.arrayBuffer().then((b) => { let s: string; try { s = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { s = new TextDecoder("windows-1250").decode(b); } return read(s); });
  if (!options || !roll) return null;
  if (!found) return <Dialog wide title="Import from Actual" onClose={onClose} footer={<Button variant="primary" busy={busy} disabled={!pasted.trim()} onClick={() => read(pasted)}>Check the list</Button>}>
    <p className="mb-5 text-sm text-dim">In Actual, open All accounts, filter by the payees you use for betting and choose Export. Nothing is saved until you have seen the summary.</p>
    <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); open(e.dataTransfer.files[0]); }} className="grid min-h-40 cursor-pointer place-content-center justify-items-center gap-2 border border-dashed border-field p-5 text-center hover:border-ink focus-within:outline-2 focus-within:outline-accent"><FileUp size={24} className="text-action" /><span className="text-base">{busy ? "Reading the file" : "Drop the CSV file here, or click to choose it"}</span>
      <input type="file" accept=".csv,.txt,text/csv" className="sr-only" onChange={(e) => { open(e.target.files?.[0]); e.target.value = ""; }} /></label>
    <Field className="mt-5" label="Or paste the list" hint="The first row names the columns: date, payee, amount, notes. A deposit is negative and a withdrawal positive, as your bank sees it."><textarea rows={5} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"date,payee,amount,notes\n2026-01-25,Betano,-500,"} className="control h-auto py-2 font-mono text-[13px]" /></Field></Dialog>;
  const money = (v: number, signed = false) => f.whole(v, signed, roll.currency), a = found.after, choices = (current: string) => [["skip", "Leave out"], ...options.bookmakers.map((b) => [`book:${b.id}`, b.name]), ...(current === "new" || !options.bookmakers.some((b) => `book:${b.id}` === current) ? [["new", "Add as a new bookmaker"]] : []), ...Object.entries(COSTS).map(([k, l]) => [`cost:${k}`, k === "other" ? l : `Cost: ${l.toLowerCase()}`])] as [string, string][];
  return <Dialog wide title="Check before saving" onClose={onClose} footer={<><Button onClick={() => { setFound(null); setPasted(""); }}>Other file</Button><Button variant="primary" busy={busy} disabled={!found.added || !!problem} onClick={() => act(async () => { await send("commit", text, c); await refresh(); onClose(); }, `${count(found.added)} entries saved`)}>Save {count(found.added)} {found.added === 1 ? "entry" : "entries"}</Button></>}>
    <p className="text-sm text-dim">{count(found.total)} transactions from {f.date(found.from)} to {f.date(found.to)}. {[`${count(found.added)} new`, found.duplicates && `${count(found.duplicates)} already saved`, found.skipped && `${count(found.skipped)} left out`, found.errorCount && `${count(found.errorCount)} unreadable`].filter(Boolean).join(", ")}.
      {found.repeated > 0 && ` ${count(found.repeated)} of the new ones repeat the day, place and amount of another in the file. They are kept, because equal deposits on one day are common.`}</p>
    <div className="scroll-thin mt-5 max-h-80 overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-panel text-[13px] text-dim"><tr className="border-b border-field"><th className={TH}>In the file</th><th className={cx(TH, "!text-left")}>Save as</th><th className={TH}>Paid out</th><th className={TH}>Came back</th></tr></thead>
      <tbody>{found.payees.map((p) => <tr key={p.payee} className={cx("border-b border-line", p.choice === "skip" && "text-faint")}><td className={cx(TD, "max-w-44 truncate")} title={p.payee}>{p.payee}<span className="ml-2 text-faint">{count(p.n)}×</span></td><td className="min-w-44 py-1 pr-4"><Select aria-label={`Save ${p.payee} as`} value={p.choice} options={choices(p.choice)} onChange={(v) => change({ payees: { ...Object.fromEntries(found.payees.map((x) => [x.payee, x.choice])), [p.payee]: v } })} /></td><td className={TD}>{money(p.out)}</td><td className={TD}>{money(p.in)}</td></tr>)}</tbody></table></div>
    {found.standIns.length > 0 && <fieldset className="mt-6"><legend className="text-sm font-medium">Older entries this list replaces</legend><p className="mt-1 mb-2 text-[13px] text-faint">They don&apos;t name a bookmaker, so they are probably the same money added up. Ticked ones stay in your history but stop counting.</p>
      {found.standIns.map((s) => <div key={s.id}><Check checked={s.replaced} onChange={(e) => change({ replace: found.standIns.filter((x) => (x.id === s.id ? e.target.checked : x.replaced)).map((x) => x.id) })} label={<span>{f.date(s.at)}, {f.money(s.amount, true, roll.currency)}{s.note && <span className="ml-2 text-faint">{s.note}</span>}</span>} /></div>)}</fieldset>}
    <Field className="mt-6 max-w-sm" label={`In your bookmaker accounts now (${unit(roll.currency)})`} error={problem || undefined} hint={`All of them together, without the ${money(a.open)} in open bets. Leave it empty to let the entries decide the balance.`}><Num value={c.inAccounts} onChange={(e) => change({ inAccounts: e.target.value })} /></Field>
    <h3 className="mt-7 mb-1 text-sm font-medium">After saving</h3><Ledger t={{ ...a, initial: a.initial_balance, moved: a.transfers + a.adjustments }} currency={roll.currency} />
    {found.errorCount > 0 && <details className="mt-5 text-sm"><summary className="text-warn">{count(found.errorCount)} rows can&apos;t be read and are not saved</summary><ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-dim">{found.errors.map((e) => <li key={e.line}>Line {e.line}: {e.message}. <span className="text-faint">{e.raw}</span></li>)}</ul></details>}
  </Dialog>;
}

export interface LedgerTotals { initial: number; deposits: number; profit: number; withdrawals: number; costs: number; moved: number; untracked: number; mismatch: number; balance: number }
/** The balance as a sum anyone can check: every line is part of it, and a line that isn't used is left out. */
export function Ledger({ t, currency }: { t: LedgerTotals; currency: string }) {
  const f = useFormat(), rows: [string, number, string?][] = [["Started with", t.initial], ["Deposited", t.deposits], ["Betting profit", t.profit], ["Withdrawn", -t.withdrawals]];
  if (t.costs) rows.push(["Costs paid from bookmaker accounts", -t.costs]);
  if (t.moved) rows.push(["Transfers and corrections", t.moved]);
  if (t.untracked) rows.push(["Untracked", t.untracked, t.untracked < 0 ? "Gone from your accounts without an entry: casino play, or bets that were never logged" : "In your accounts without an entry: a missing deposit, or bets that were never logged"]);
  return <div className="text-[15px]"><dl>{rows.map(([k, v, why]) => <div key={k} className="flex items-baseline justify-between gap-6 border-b border-line py-2.5"><dt>{k}{why && <span className="mt-0.5 block max-w-sm text-[13px] text-faint">{why}</span>}</dt><dd className={cx("figure whitespace-nowrap", k === "Betting profit" || k === "Untracked" ? tone(v) : "")}>{f.money(v, k !== "Started with", currency)}</dd></div>)}
    <div className="flex items-baseline justify-between gap-6 border-t border-field py-3 text-lg font-medium"><dt>Balance</dt><dd className="figure whitespace-nowrap">{f.money(t.balance, false, currency)}</dd></div></dl>
    {t.mismatch !== 0 && <p role="alert" className="mt-2 border border-warn/40 p-3 text-sm text-warn">These lines add up to {f.money(t.balance - t.mismatch, false, currency)}, which is {f.money(t.mismatch, true, currency)} away from the balance. An entry is counted that has no line here.</p>}</div>;
}
