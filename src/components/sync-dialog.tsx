"use client";
import { useEffect, useRef, useState } from "react";
import type { SyncJob } from "@/lib/server/sync";
import { SYNC_SOURCES, type SyncSource } from "@/lib/bookmakers";
import { api, useApi, useRefresh, type Options } from "./api";
import { count, useFormat } from "./format";
import { Select } from "./menus";
import { Button, Check, cx, Dialog, Field, useAction } from "./ui";

export interface SyncStatus { available: boolean; isOwner: boolean; setup: { lacks: "files" | "windows" | "python"; dir: string; browser: boolean } | null; job: SyncJob | null; last: { source: SyncSource; covered_to: number }[] }
const STATE = { waiting: "Waiting", reading: "Reading history", login: "Needs your sign-in", done: "Done", skipped: "Skipped", failed: "Not read" } as const;

/** The window keeps asking the app while it is open, so it moves on to the choice of bookmakers by itself once everything is installed. */
function Setup({ lacks, dir, browser }: NonNullable<SyncStatus["setup"]>) {
  const [act] = useAction(), command = `cd '${dir.replaceAll("'", "'\\''")}' && python3.14 -m venv .venv && .venv/bin/pip install -r requirements.txt${browser ? "" : " && .venv/bin/playwright install chromium"}`;
  if (lacks === "windows") return <p className="text-sm text-dim">Reading from your accounts works only on a Mac. You can still import a CSV file or add bets by hand.</p>;
  if (lacks === "files") return <p className="text-sm text-dim">The reader for bookmaker accounts isn’t part of this project. Import a CSV file or add bets by hand.</p>;
  return <div className="text-sm text-dim">
    <p>Reading from your accounts needs {browser ? "Python, which isn\u2019t" : "Python and a browser it can open, which aren\u2019t"} set up here yet. You do this once.</p>
    <ol className="mt-4 list-decimal space-y-4 pl-5 marker:text-faint">
      <li>Install <a className="text-ink underline underline-offset-4 hover:text-action" href="https://www.python.org/downloads/" target="_blank" rel="noreferrer">Python 3.14</a>, if you don&apos;t have it.</li>
      <li>Open a new Terminal window, paste this and press Enter:
        <code className="mt-2 mb-3 block bg-raised p-3 text-[13px] leading-5 break-words text-ink select-all">{command}</code>
        <Button onClick={() => act(() => navigator.clipboard.writeText(command), "Copied")}>Copy</Button></li>
      <li>Leave this window open. It continues by itself when the install is finished.</li>
    </ol></div>;
}

export function SyncDialog({ options, onClose }: { options: Options; onClose: () => void }) {
  const [poll, setPoll] = useState(true), { data, mutate } = useApi<SyncStatus>("/api/sync", poll ? 1200 : 0), refresh = useRefresh(), f = useFormat(), [act, busy] = useAction();
  const [sources, setSources] = useState<SyncSource[]>(["betano", "fortuna", "chance", "kingsbet"]), [days, setDays] = useState(""), [again, setAgain] = useState(false);
  const real = options.bankrolls.filter((b) => !b.isDemo && !b.archived), [bankroll, setBankroll] = useState(String(real.find((b) => b.id === options.settings.defaultBankrollId)?.id ?? real[0]?.id ?? ""));
  const job = again && !data?.job?.running ? null : data?.job, running = !!job?.running, was = useRef(false);
  useEffect(() => { if (was.current && !running) void refresh(); was.current = running; }, [running, refresh]);
  const send = (body: object) => act(async () => { setPoll(true); await mutate(await api<SyncStatus>("/api/sync", "POST", body), { revalidate: false }); setAgain(false); });
  if (!data) return <Dialog title="Sync bets" onClose={onClose}><p className="text-dim">Checking…</p></Dialog>;
  if (!data.available) return <Dialog title="Sync bets" onClose={onClose}>{data.setup ? <Setup {...data.setup} /> : <p className="text-sm text-dim">Only the first account on this computer can use the saved bookmaker sessions.</p>}</Dialog>;
  if (job) return (
    <Dialog title={running ? "Syncing bets" : "Sync finished"} onClose={onClose} footer={running ? <Button variant="danger" busy={busy} onClick={() => send({ action: "cancel" })}>Stop</Button> : <><Button onClick={() => setAgain(true)}>Sync again</Button><Button variant="primary" onClick={onClose}>Done</Button></>}>
      {job.error && <p role="alert" className="mb-3 text-sm text-neg">{job.error}</p>}
      <ul className="divide-y divide-line">{job.sources.map((s) => <li key={s.key} className="py-3 first:pt-0">
        <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{s.name}</span><span className={cx("text-xs", s.state === "login" ? "text-warn" : s.state === "failed" ? "text-neg" : "text-dim", s.state === "reading" && "animate-pulse")}>{STATE[s.state]}</span></div>
        {s.state === "login" && <div className="mt-2 border border-warn/40 p-3">{s.loginHint && <p role="alert" className="mb-2 text-sm text-warn">{s.loginHint}</p>}<p className="mb-3 text-sm">Sign in to {s.name} in the browser window that opened, then continue here. The tracker never sees your password.</p><div className="flex gap-2"><Button variant="primary" busy={busy} onClick={() => send({ action: "continue", source: s.key })}>I&apos;ve signed in</Button><Button busy={busy} onClick={() => send({ action: "skip", source: s.key })}>Skip {s.name}</Button></div></div>}
        {s.message && s.message !== job.error && <p className="mt-1 text-sm text-dim">{s.message}</p>}
        {s.report && <p className="mt-1 text-sm text-dim">{[[s.report.added, "added"], [s.report.settled, "settled"], [s.report.linked, "matched to bets you already had"], [s.report.named, "got a league or a fuller name"], [s.report.open, "still open"], [s.report.unchanged, "unchanged"]].filter(([n]) => n).map(([n, l]) => `${count(n as number)} ${l}`).join(", ") || "Nothing new"}</p>}
        {s.warnings.map((w) => <p key={w} className="mt-1 text-sm text-warn">{w}</p>)}
        {s.skipped.length > 0 && <details className="mt-1 text-sm"><summary className="text-dim">{s.skipped.length} left out by the rules in betano.py</summary><ul className="mt-1 space-y-0.5 text-xs text-dim">{s.skipped.map((x) => <li key={x.ticket_id}>{x.ticket_id}: {x.reason}</li>)}</ul></details>}
        {!!s.report?.review.length && <details open className="mt-1 text-sm"><summary className="text-warn">{s.report.review.length} to check yourself</summary><ul className="mt-1 max-h-48 space-y-1.5 overflow-y-auto text-xs text-dim">{s.report.review.map((x, i) => <li key={i}><span className="text-ink">{x.label || x.ticket}</span> ({x.ticket}): {x.reason}</li>)}</ul></details>}
      </li>)}</ul>
    </Dialog>);
  return (
    <Dialog title="Sync bets" onClose={onClose} footer={<Button variant="primary" busy={busy} disabled={!sources.length || !bankroll} onClick={() => send({ action: "start", sources, bankrollId: Number(bankroll), days: days ? Number(days) : null })}>Start sync</Button>}>
      <p className="mb-3 text-sm text-dim">Reads your history with the saved sign-ins. Bookmakers are read at the same time, each in its own browser window. Nothing is changed at the bookmaker or in Bet-Analytix.</p>
      <div className="mb-4 divide-y divide-line border border-line px-3">{SYNC_SOURCES.map(([k, name]) => { const last = data.last.find((l) => l.source === k); return <Check key={k} checked={sources.includes(k)} onChange={(e) => setSources(e.target.checked ? [...sources, k] : sources.filter((x) => x !== k))}
        label={<span>{name}<span className="ml-2 text-xs text-faint">{k === "bax" ? "whole history, for moving over" : last ? `read up to ${f.dateTime(last.covered_to)}` : "not read yet"}</span></span>} />; }).map((c) => <div key={c.key}>{c}</div>)}</div>
      <div className="grid grid-cols-2 gap-3"><Field label="Read bookmakers from"><Select value={days} options={[["", "Where it left off"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last year"]]} onChange={setDays} /></Field>
        <Field label="Put new bets in"><Select value={bankroll} options={real.map((b) => [String(b.id), b.name])} onChange={setBankroll} /></Field></div>
    </Dialog>
  );
}
