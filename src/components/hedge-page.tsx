"use client";
import { useState } from "react";
import type { BetView } from "@/lib/server/bets";
import { hedge, hedgeAt, type HedgeInput } from "@/lib/engine/calculators";
import { Decimal, fromOddsInt, parseDecimal } from "@/lib/engine/money";
import { useApi } from "./api";
import { count, tone, useFormat, unit } from "./format";
import { Reveal } from "./motion";
import { Check, cx, Field, Num, Segmented } from "./ui";

const money = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amt = (d: Decimal, signed = false) => `${d.lt(0) ? "\u2212" : signed && d.gt(0) ? "+" : ""}${money.format(d.abs().toNumber())}`;
type Pick = "equal" | "cover" | "own";

export function HedgePage() {
  const [v, setV] = useState({ stake: "500", odds: "3.00", hedge: "1.80", fee: "0" }), [mode, setMode] = useState<"back" | "lay">("back"), [freebet, setFree] = useState(false), [pick, setPick] = useState<Pick>("equal"), [own, setOwn] = useState(0), [from, setFrom] = useState<BetView | null>(null);
  const num = (k: keyof typeof v, min: number, above = false, max?: number) => { const d = parseDecimal(v[k]); return d && (above ? d.gt(min) : d.gte(min)) && (max === undefined || d.lt(max)) ? d : null; };
  const stake = num("stake", 0, true), odds = num("odds", 1, true), price = num("hedge", 1, true), fee = v.fee.trim() ? num("fee", 0, false, 100) : new Decimal(0);
  const input = (k: keyof typeof v, label: string, ok: unknown, problem: string, hint?: string) => <Field label={label} hint={hint} error={v[k].trim() && !ok ? problem : undefined}><Num value={v[k]} onChange={(e) => { setV({ ...v, [k]: e.target.value }); if (k === "stake" || k === "odds") setFrom(null); }} className="!h-14 !text-xl font-medium [font-stretch:112%]" /></Field>;
  const ready: HedgeInput | null = stake && odds && price && fee ? { stake, odds, hedgeOdds: price, mode, commissionPct: fee, freebet } : null;
  const use = (b: BetView) => { setFrom(b); setFree(b.freebet); setPick("equal"); setV({ ...v, stake: String(b.stake / 100), odds: fromOddsInt(b.odds).toString() }); };
  return <>
    <p className="max-w-2xl text-lg text-dim">You have a bet running. Put in the price you can get on the other side, then choose how much of the result to lock in.</p>
    <OpenBets chosen={from?.id} onPick={use} />
    <div className="grid gap-x-[clamp(32px,6vw,110px)] gap-y-14 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
      <div className="grid content-start gap-x-6 gap-y-6 sm:max-lg:grid-cols-2">
        {from && <p className="col-span-full border-l-[3px] border-action pl-4 text-sm"><span className="block font-semibold">{from.event}</span><span className="text-dim">{[from.selection, from.bookmaker, unit(from.currency)].filter(Boolean).join(", ")}</span></p>}
        {input("stake", "Your stake", stake, "Enter an amount above 0")}{input("odds", "Your odds", odds, "Decimal odds must be above 1")}
        <div className="col-span-full"><Check label="It was a free bet (stake not returned)" checked={freebet} onChange={(e) => { setFree(e.target.checked); if (pick === "cover") setPick("equal"); }} /></div>
        <div className="col-span-full"><Segmented label="Hedge by" value={mode} onChange={setMode} options={[["back", "Back the other side"], ["lay", "Lay the same side"]]} /></div>
        {input("hedge", mode === "back" ? "Odds on the other side" : "Lay odds now", price, "Decimal odds must be above 1")}{input("fee", "Commission %", fee, "Between 0 and 100", "Taken from the hedge's winnings")}
      </div>
      {ready ? <Result input={ready} pick={pick} setPick={setPick} own={own} setOwn={setOwn} /> : <p className="self-center text-lg text-dim">Fill in the stake and both prices to see the hedge.</p>}
    </div>
    <p className="max-w-3xl border-t border-line pt-6 text-sm text-dim">Backing the other side only works when exactly those two outcomes are possible: in football, the other side of a home win is &ldquo;draw or away&rdquo;, not &ldquo;away&rdquo;. Check that both bookmakers settle extra time and voids the same way.</p>
  </>;
}
function OpenBets({ chosen, onPick }: { chosen?: number; onPick: (b: BetView) => void }) {
  const f = useFormat(), { data } = useApi<{ total: number; bets: BetView[] }>("/api/bets?status=pending&side=back&sort=placed_at&dir=desc&size=50");
  if (!data?.total) return null;
  return <section><h2 className="mb-3 text-sm text-dim">Start from an open bet{data.total > data.bets.length && `, the newest ${count(data.bets.length)}`}</h2>
    <ul className="no-bar flex snap-x gap-3 overflow-x-auto pb-1">{data.bets.map((b) => <li key={b.id} className="shrink-0 snap-start"><button type="button" aria-pressed={chosen === b.id} onClick={() => onPick(b)} className={cx("block h-full w-64 border-t-[3px] bg-panel p-4 text-left hover:bg-raised", chosen === b.id ? "border-action" : "border-transparent")}><span className="block truncate font-medium">{b.event}</span><span className="block truncate text-sm text-faint">{b.selection || b.market || `${b.legs.length} selections`}</span><span className="mt-3 flex items-baseline justify-between"><span className="text-lg font-medium">{f.odds(b.odds)}</span><span className="text-sm text-dim">{f.whole(b.stake, false, b.currency)}{b.freebet && ", free"}</span></span></button></li>)}</ul></section>;
}
function Result({ input, pick, setPick, own, setOwn }: { input: HedgeInput; pick: Pick; setPick: (p: Pick) => void; own: number; setOwn: (v: number) => void }) {
  const plan = hedge(input), limit = Math.max(plan.most.toNumber(), plan.equal.hedgeStake.toNumber(), plan.cover.toNumber()) * 1.1, step = limit > 2000 ? 5 : limit > 200 ? 1 : 0.1;
  const x = pick === "equal" ? plan.equal.hedgeStake : pick === "cover" ? plan.cover : new Decimal(Math.min(own, limit)), r = hedgeAt(input, x), lay = input.mode === "lay";
  const a = r.ifFirstWins.toNumber(), b = r.ifHedgeWins.toNumber(), top = Math.max(1, ...[hedgeAt(input, 0), hedgeAt(input, limit)].flatMap((e) => [Math.abs(e.ifFirstWins.toNumber()), Math.abs(e.ifHedgeWins.toNumber())]));
  const worst = Decimal.min(r.ifFirstWins, r.ifHedgeWins), choices: [Pick, string][] = [["equal", "Same either way"], ...(input.freebet ? [] : [["cover", "Get my stake back"] as [Pick, string]]), ["own", "My own amount"]];
  return <div className="figures min-w-0">
    <Segmented label="Aim" value={pick} onChange={(p) => { if (p === "own") setOwn(Number(x.toFixed(2))); setPick(p); }} options={choices} />
    <p className="mt-8 text-base text-dim">{lay ? "Lay this much" : "Put this on the other side"}</p>
    <p className="disp mt-3 text-[clamp(48px,8.4vw,148px)] whitespace-nowrap [font-variant-numeric:proportional-nums]">{amt(x)}</p>
    <p className="mt-3 text-sm text-dim">{lay ? `Your liability at the exchange is ${amt(r.liability)}.` : `At odds of ${new Decimal(input.hedgeOdds).toString()}.`} {worst.gt(0) ? <span className="text-pos">You win at least {amt(worst)} whatever happens.</span> : worst.eq(0) ? "At worst you come out level." : <span className="text-neg">You can still lose {amt(worst.abs())}.</span>}</p>
    <input type="range" aria-label="Amount to hedge" min={0} max={limit} step={step} value={x.toNumber()} onChange={(e) => { setOwn(Number(e.target.value)); setPick("own"); }} className="mt-8 h-8 w-full cursor-ew-resize" />
    <div className="flex justify-between text-[13px] text-faint"><span>No hedge</span><span>All on the hedge</span></div>
    <Reveal kind="group" className="mt-12 grid gap-10 sm:grid-cols-2">{([["If your bet wins", r.ifFirstWins, a], ["If the hedge wins", r.ifHedgeWins, b]] as const).map(([label, d, n]) => <div key={label}><div aria-hidden className="relative h-56 border-b border-line bg-panel"><i className="absolute inset-x-0 top-1/2 h-px bg-field" /><i className={cx("absolute inset-x-0 transition-[height] duration-300 ease-drive", n >= 0 ? "bottom-1/2 bg-pos" : "top-1/2 bg-neg")} style={{ height: `${(Math.abs(n) / top) * 48}%` }} /></div>
      <p className="mt-4 text-sm text-dim">{label}</p><p className={cx("disp mt-2 text-[clamp(28px,3.4vw,52px)]", tone(n))}>{amt(d, true)}</p></div>)}</Reveal>
  </div>;
}
