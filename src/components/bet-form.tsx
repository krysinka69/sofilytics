"use client";
import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import type { BetView } from "@/lib/server/bets";
import { fromMinor, fromOddsInt, parseDecimal, toMinor, toOddsInt } from "@/lib/engine/money";
import { BET_TYPES, combinations, combinedOdds, LEG_STATUSES, settle, type BetType, type LegStatus, type Side, type Status } from "@/lib/engine/settle";
import { zonedToMs } from "@/lib/engine/time";
import { api, ApiError, useRefresh, type Named, type Options } from "./api";
import { formatters, percent, tone, TYPE_LABEL, unit } from "./format";
import { Select, Suggest } from "./menus";
import type { Original } from "@/lib/server/bets";
import { betNote, RESULT_LINE, STATUS_CHOICES } from "./status";
import { Button, Check, cx, Dialog, Field, Input, Num, Segmented, useToast } from "./ui";

interface Leg { key: number; event: string; sport: string; competition: string; market: string; selection: string; odds: string; status: LegStatus }
/** What was used before for this sport, or for all sports while none is entered. */
const ofSport = (list: Named[], sport: string) => { const s = sport.trim().toLowerCase(), mine = list.filter((x) => !s || x.sport?.toLowerCase() === s); return [...new Set(mine.map((x) => x.name))]; };
/** The bookmaker's own words, shown where the English ones differ from them. */
const Wording = ({ was, market, selection }: { was?: Original | null; market: string; selection: string }) => { const text = was && [was.market, was.selection].filter((t) => t && t !== market && t !== selection).join(", "); return text ? <p className="text-[13px] text-faint">At the bookmaker: {text}</p> : null; };
let legKey = 0;
const blankLeg = (): Leg => ({ key: ++legKey, event: "", sport: "", competition: "", market: "", selection: "", odds: "", status: "pending" });
const str = (int: number | null | undefined, from: (v: number) => { toString(): string }) => (int === null || int === undefined ? "" : from(int).toString());

export function BetForm({ bet, options, onClose }: { bet?: BetView; options: Options; onClose: () => void }) {
  const s = options.settings, f = useMemo(() => formatters(s), [s]), refresh = useRefresh(), toast = useToast();
  const rolls = options.bankrolls.filter((b) => !b.archived || b.id === bet?.bankrollId);
  const [v, setV] = useState(() => ({
    type: (bet?.type ?? "single") as BetType, side: (bet?.side ?? "back") as Side, status: (bet?.status ?? "pending") as Status,
    at: f.input(bet?.placedAt ?? Date.now()), event: bet?.event ?? "", selection: bet?.selection ?? "", market: bet?.market ?? "", sport: bet?.sport ?? "", competition: bet?.competition ?? "", country: bet?.country ?? "",
    odds: str(bet?.odds, fromOddsInt), stake: str(bet?.stake, fromMinor), bookmaker: String(bet ? bet.bookmakerId ?? "" : s.defaultBookmakerId ?? ""),
    bankroll: String(bet?.bankrollId ?? (rolls.some((r) => r.id === s.defaultBankrollId) ? s.defaultBankrollId : rolls[0]?.id) ?? ""),
    closing: str(bet?.closingOdds, fromOddsInt), probability: bet?.probability ?? "", commission: bet?.commission ?? "", bonus: str(bet?.bonus, fromMinor), cashout: str(bet?.cashout, fromMinor), payout: str(bet?.payoutOverride, fromMinor),
    tipster: bet?.tipster ?? "", category: bet?.category ?? "", notes: bet?.notes ?? "", tags: bet?.tags.join(", ") ?? "", live: bet?.live ?? false, freebet: bet?.freebet ?? false, sizes: bet?.systemSizes ?? ([] as number[]),
  }));
  const [legs, setLegs] = useState<Leg[]>(() => bet?.legs.length ? bet.legs.map((l) => ({ key: ++legKey, event: l.event, sport: l.sport ?? "", competition: l.competition ?? "", market: l.market ?? "", selection: l.selection ?? "", odds: str(l.odds, fromOddsInt), status: l.status })) : [blankLeg(), blankLeg()]);
  const [errors, setErrors] = useState<Record<string, string>>({}), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [autoOdds, setAutoOdds] = useState(!bet);
  const put = (c: Partial<typeof v>) => { setV((x) => ({ ...x, ...c })); setErrors({}); setMessage(""); };
  const text = (k: "event" | "selection" | "market" | "sport" | "competition" | "country" | "odds" | "stake" | "closing" | "probability" | "commission" | "bonus" | "cashout" | "payout" | "tipster" | "category" | "tags" | "at") => ({ value: v[k], onChange: (e: { target: { value: string } }) => put({ [k]: e.target.value }) });
  const setLeg = (key: number, c: Partial<Leg>) => setLegs((all) => all.map((l) => (l.key === key ? { ...l, ...c } : l)));
  const multi = v.type !== "single", currency = options.bankrolls.find((b) => String(b.id) === v.bankroll)?.currency ?? s.currency;

  const parsedLegs = legs.map((l) => ({ odds: parseDecimal(l.odds), status: l.status }));
  const legsReady = parsedLegs.every((l) => l.odds?.gte(1));
  const product = multi && legsReady ? combinedOdds(v.type, parsedLegs.map((l) => ({ odds: toOddsInt(l.odds!), status: l.status })), v.sizes) : null;
  const useProduct = v.type === "system" || (v.type === "accumulator" && autoOdds);
  const oddsText = useProduct ? (product ? fromOddsInt(product).toString() : "") : v.odds;
  const preview = (() => {
    const odds = parseDecimal(oddsText), stake = parseDecimal(v.stake), opt = (t: string) => { const d = parseDecimal(t); return d ? toMinor(d) : null; };
    if (!odds?.gte(1) || !stake?.gte(0) || (multi && !legsReady) || (v.type === "system" && !v.sizes.length)) return null;
    const closing = parseDecimal(v.closing), p = parseDecimal(v.probability), commission = parseDecimal(v.commission);
    return settle({ type: v.type, side: v.side, status: v.status, odds: toOddsInt(odds), stake: toMinor(stake), freebet: v.freebet, commission: commission?.toString(), bonus: opt(v.bonus), cashout: opt(v.cashout), payoutOverride: opt(v.payout),
      systemSizes: v.sizes, legs: multi ? parsedLegs.map((l) => ({ odds: toOddsInt(l.odds!), status: l.status })) : [], closingOdds: closing?.gte(1) ? toOddsInt(closing) : null, probability: p?.gt(0) && p.lte(100) ? p.toString() : null });
  })();

  async function save(again: boolean) {
    setBusy(true); setErrors({}); setMessage("");
    const m = /^(\d+)-(\d+)-(\d+)T(\d+):(\d+)/.exec(v.at);
    try {
      if (!m) throw new ApiError("Enter the date and time.", 400, { placedAt: "Enter the date and time" });
      const body = {
        bankrollId: Number(v.bankroll), bookmakerId: v.bookmaker ? Number(v.bookmaker) : null, placedAt: zonedToMs(+m[1], +m[2], +m[3], +m[4], +m[5], s.timezone), type: v.type, side: multi ? "back" : v.side, status: v.status,
        sport: v.sport, country: v.country, competition: v.competition, event: v.event, market: v.market, selection: v.selection, odds: oddsText, stake: v.stake, freebet: v.freebet, live: v.live, commission: v.commission, bonus: v.bonus,
        cashout: v.status === "cashed_out" ? v.cashout : "", payoutOverride: v.payout, systemSizes: v.type === "system" ? v.sizes : null, closingOdds: v.closing, probability: v.probability, tipster: v.tipster, category: v.category, notes: v.notes,
        tags: v.tags.split(",").map((t) => t.trim()).filter(Boolean), legs: multi ? legs.map(({ key: _key, ...l }) => l) : [],
      };
      const saved = await api<BetView>(bet ? `/api/bets/${bet.id}` : "/api/bets", bet ? "PUT" : "POST", body);
      await refresh();
      toast(betNote(saved, f, bet ? "Bet updated" : "Bet added"));
      if (again) { put({ event: "", selection: "", odds: "", closing: "", probability: "", cashout: "", payout: "", bonus: "", notes: "", status: "pending", at: f.input(Date.now()) }); setLegs([blankLeg(), blankLeg()]); setBusy(false); document.getElementById("bet-event")?.focus(); }
      else onClose();
    } catch (e) { setMessage((e as Error).message); if (e instanceof ApiError) setErrors(e.fields); setBusy(false); }
  }
  return (
    <Dialog wide line={RESULT_LINE[preview?.status ?? v.status]} title={bet ? "Edit bet" : "Add bet"} onClose={onClose} footer={<>
      <div className="mr-auto text-sm" aria-live="polite">{message ? <span className="text-neg">{message}</span> : preview && (preview.profit === null
        ? <span className="text-dim">Returns <b className="font-semibold text-ink">{f.money(preview.potentialPayout, false, currency)}</b> if it wins{v.side === "lay" && <>, risks {f.money(preview.risk, false, currency)}</>}</span>
        : <span className="text-dim">Profit <b className={cx("font-semibold", tone(preview.profit))}>{f.money(preview.profit, true, currency)}</b></span>)}
        {preview?.clv != null && <span className="ml-3 text-dim">CLV {percent(preview.clv / 10_000, true, 2)}</span>}{preview?.ev != null && <span className="ml-3 text-dim">EV {percent(preview.ev / 10_000, true, 2)}</span>}</div>
      {!bet && <Button busy={busy} onClick={() => save(true)}>Save and add another</Button>}<Button variant="primary" busy={busy} type="submit" form="bet-form">{bet ? "Save changes" : "Save bet"}</Button></>}>
      <form id="bet-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(false); }}>
        <div className="flex flex-wrap justify-between gap-x-10 gap-y-2"><Segmented label="Bet type" value={v.type} onChange={(type) => put({ type, ...(type !== "single" ? { side: "back" as const } : {}) })} options={BET_TYPES.map((t) => [t, TYPE_LABEL[t]] as const)} />
          {!multi && <Segmented label="Side" value={v.side} onChange={(side) => put({ side, ...(side === "lay" ? { freebet: false } : {}) })} options={[["back", "Back"], ["lay", "Lay"]]} />}</div>
        {!multi ? <>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Event" error={errors.event}><Input id="bet-event" autoFocus {...text("event")} placeholder="Sparta Praha - Slavia Praha" /></Field><Field label="Selection" error={errors.selection}><Input {...text("selection")} placeholder="Over 2.5" /></Field></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><Field label="Sport"><Suggest options={options.sport} {...text("sport")} /></Field><Field label="Competition" hint={bet?.leagueGuess && v.competition === bet.competition ? "Worked out from the teams" : undefined}><Suggest options={[...new Set([...ofSport(options.leagues, v.sport), ...options.settings.competitions])]} {...text("competition")} /></Field><Field label="Market"><Suggest options={ofSport(options.markets, v.sport)} {...text("market")} /></Field></div>
          <Wording was={bet?.original} market={v.market} selection={v.selection} />
        </> : <fieldset className="space-y-2"><legend className="mb-1 text-xs text-dim">Selections {errors.legs && <span className="text-neg">{errors.legs}</span>}</legend>
          {legs.map((l, i) => <div key={l.key} className="grid grid-cols-2 gap-2 border border-line p-2.5 sm:grid-cols-[2fr_1.6fr_1fr_1.2fr_84px_112px_34px]">
            <Input id={i ? undefined : "bet-event"} aria-label={`Event ${i + 1}`} placeholder="Event" value={l.event} onChange={(e) => setLeg(l.key, { event: e.target.value })} aria-invalid={!!errors[`legs.${i}.event`]} /><Input aria-label={`Selection ${i + 1}`} placeholder="Selection" value={l.selection} onChange={(e) => setLeg(l.key, { selection: e.target.value })} />
            <Suggest options={options.sport} aria-label={`Sport ${i + 1}`} placeholder="Sport" value={l.sport} onChange={(e) => setLeg(l.key, { sport: e.target.value })} /><Suggest options={ofSport(options.markets, l.sport)} aria-label={`Market ${i + 1}`} placeholder="Market" value={l.market} onChange={(e) => setLeg(l.key, { market: e.target.value })} />
            <Num aria-label={`Odds ${i + 1}`} placeholder="Odds" value={l.odds} onChange={(e) => setLeg(l.key, { odds: e.target.value })} /><Select aria-label={`Result ${i + 1}`} value={l.status} options={STATUS_CHOICES.filter((o) => (LEG_STATUSES as readonly string[]).includes(o[0]))} onChange={(x) => setLeg(l.key, { status: x as LegStatus })} />
            <button type="button" aria-label={`Remove selection ${i + 1}`} disabled={legs.length <= 2} onClick={() => { setLegs(legs.filter((x) => x.key !== l.key)); put({ sizes: v.sizes.filter((k) => k < legs.length) }); }} className="grid h-10 place-items-center text-faint hover:text-neg disabled:opacity-30"><Trash2 size={15} /></button></div>)}
          <Button variant="ghost" onClick={() => setLegs([...legs, blankLeg()])} disabled={legs.length >= 20}><Plus size={14} />Add selection</Button>
          {v.type === "system" && <div><p className="mb-1 text-xs text-dim">Combinations covered by the stake {errors.systemSizes && <span className="text-neg">{errors.systemSizes}</span>}</p><div className="flex flex-wrap gap-x-4">{legs.map((_, i) => i + 1).map((k) => <Check key={k} label={`${k} of ${legs.length} (${combinations(legs.length, k)})`} checked={v.sizes.includes(k)} onChange={(e) => put({ sizes: e.target.checked ? [...v.sizes, k].sort((a, b) => a - b) : v.sizes.filter((x) => x !== k) })} />)}</div></div>}
        </fieldset>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label={v.type === "system" ? "Odds if all win" : "Odds"} error={errors.odds} hint={v.type === "accumulator" ? <button type="button" className="link" onClick={() => { if (autoOdds) put({ odds: oddsText }); setAutoOdds(!autoOdds); }}>{autoOdds ? "Enter boosted odds" : "Use combined odds"}</button> : undefined}><Num value={oddsText} readOnly={useProduct} onChange={(e) => put({ odds: e.target.value })} /></Field>
          <Field label={v.side === "lay" ? "Backer's stake" : `Stake (${unit(currency)})`} error={errors.stake}><Num {...text("stake")} /></Field>
          <Field label="Bookmaker"><Select value={v.bookmaker} options={[["", "None"], ...options.bookmakers.map((b) => [String(b.id), b.name] as const)]} onChange={(bookmaker) => put({ bookmaker })} /></Field>
          <Field label="Result" hint={multi && v.status === "pending" ? "Follows the selections" : undefined}><Select value={v.status} options={STATUS_CHOICES} onChange={(x) => put({ status: x as Status })} /></Field>
          {v.status === "cashed_out" && <Field label="Cash-out amount" error={errors.cashout}><Num {...text("cashout")} /></Field>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Placed" error={errors.placedAt}><Input type="datetime-local" {...text("at")} /></Field>
          <Field label="Bankroll" error={errors.bankrollId}><Select value={v.bankroll} options={rolls.map((b) => [String(b.id), `${b.name} (${b.currency})`])} onChange={(bankroll) => put({ bankroll })} /></Field>
        </div>
        <div className="flex flex-wrap gap-x-5"><Check label="Live bet" checked={v.live} onChange={(e) => put({ live: e.target.checked })} />{v.side === "back" && <Check label="Free bet (stake not returned)" checked={v.freebet} onChange={(e) => put({ freebet: e.target.checked })} />}</div>
        <details open={!!(bet && (bet.tipster || bet.category || bet.notes || bet.tags.length || bet.payoutOverride !== null || bet.closingOdds !== null || bet.probability !== null))}><summary className="text-sm link">Tipster, category, tags, notes, payout and closing odds</summary>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Tipster or source"><Suggest options={options.tipster} {...text("tipster")} /></Field><Field label="Category"><Suggest options={options.category} {...text("category")} /></Field><Field label="Country"><Suggest options={options.country} {...text("country")} /></Field>
            <Field label="Commission %" hint="Taken from winnings" error={errors.commission}><Num {...text("commission")} /></Field><Field label="Bonus" hint="Added when it wins" error={errors.bonus}><Num {...text("bonus")} /></Field><Field label="Actual payout" hint="Only if it differs from the odds" error={errors.payoutOverride}><Num {...text("payout")} /></Field>
            <Field label="Closing odds" hint="For CLV" error={errors.closingOdds}><Num {...text("closing")} /></Field><Field label="Your probability %" hint="For expected value" error={errors.probability}><Num {...text("probability")} /></Field>
            <Field label="Tags" hint="Separate with commas" className="col-span-2 sm:col-span-3"><Input {...text("tags")} /></Field>
            <Field label="Notes" className="col-span-2 sm:col-span-3"><textarea className="control !h-20 py-2" value={v.notes} onChange={(e) => put({ notes: e.target.value })} maxLength={5000} /></Field>
          </div></details>
      </form>
    </Dialog>
  );
}
