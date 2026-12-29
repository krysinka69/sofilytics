"use client";
import { SlidersHorizontal, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { filterFromParams, filterToParams, RANGES, token, withSports, type Filter } from "@/lib/filters";
import { VIEW_ONLY } from "@/lib/brand";
import { countryGroup, EUROPE, TOP } from "@/lib/leagues";
import { BET_TYPES } from "@/lib/engine/settle";
import { api, useOptions, useRefresh, type Named, type Options } from "./api";
import { TYPE_LABEL } from "./format";
import { STATUS_CHOICES } from "./status";
import { Menu, MultiSelect, ROW, Select, TreeSelect, type Group, type Section } from "./menus";
import { Button, Dialog, Field, Input, Num, useAction } from "./ui";

/** The address bar holds the filters, so a view can be bookmarked and reloaded. Written directly, because the pages
    need nothing new from the server and a choice should show at once. */
export function useFilter(): { filter: Filter; query: string; set: (change: Partial<Filter>) => void; replace: (f: Filter) => void } {
  const params = useSearchParams(), path = usePathname();
  const filter = useMemo(() => { try { return filterFromParams(new URLSearchParams(params)); } catch { return {}; } }, [params]);
  const replace = useCallback((f: Filter) => { const q = filterToParams(f).toString(); history.replaceState(null, "", q ? `${path}?${q}` : path); }, [path]);
  const set = useCallback((change: Partial<Filter>) => replace({ ...filter, ...change }), [filter, replace]);
  return { filter, query: filterToParams(filter).toString(), set, replace };
}
const named = (v: string[]) => v.map((x) => [x, x] as const);
const byId = (v: { id: number; name: string }[]) => v.map((x) => [String(x.id), x.name] as const);

/** One section for each sport that was bet on, or only for the sports chosen in the filter. */
function sections(all: Named[], order: string[], chosen: string[] | undefined, groups: (sport: string | null, list: Named[]) => Group[]): Section[] {
  const sports = [...new Set(all.map((x) => x.sport))].filter((s) => !chosen?.length || (s !== null && chosen.includes(s))), place = (s: string | null) => { const i = s === null ? -1 : order.indexOf(s); return i < 0 ? 999 : i; };
  return sports.sort((a, b) => place(a) - place(b)).map((s) => ({ label: s ?? "No sport", groups: groups(s, all.filter((x) => x.sport === s)).filter((g) => g.rows.length) })).filter((s) => s.groups.length);
}
const row = (x: Named) => [token(x.sport, x.name), x.name] as const;
/** Top leagues first, then European cups, then each country, the most used first. */
function leagueGroups(sport: string | null, list: Named[]): Group[] {
  const top = (sport && TOP[sport]) || [], countries = [...new Set(list.map((x) => x.country))].filter((c): c is string => !!c).sort((a, b) => +(b === EUROPE) - +(a === EUROPE));
  return [{ label: "Top leagues", all: token(sport, "@top"), rows: top.flatMap((n) => list.filter((x) => x.name === n)).map(row) },
    ...countries.map((c) => ({ label: countryGroup(c), all: token(sport, `@${c}`), rows: list.filter((x) => x.country === c).map(row) })),
    { label: "Other", rows: list.filter((x) => !x.country && x.alone).map(row) }];
}
type Part = { filter: Filter; set: (c: Partial<Filter>) => void; options: Options };
/** The three that go together: the markets and leagues on offer are those of the chosen sport. */
function SportFilters({ filter, set, options }: Part) {
  const pick = filter.sport?.length === 1 ? filter.sport[0].toLowerCase() : "these sports";
  return <>
    <MultiSelect label="Sport" options={named(options.sport)} value={filter.sport ?? []} onChange={(sport) => set(withSports(filter, sport))} />
    <TreeSelect label="Competition" sections={sections(options.leagues, options.sport, filter.sport, leagueGroups)} value={filter.competition ?? []} onChange={(competition) => set({ competition })} empty={filter.sport?.length ? `No league known for ${pick} yet. The next sync adds the ones your bookmakers name.` : "No league known yet"} />
    <TreeSelect label="Market" sections={sections(options.markets, options.sport, filter.sport, (_, list) => [{ label: "", rows: list.filter((x) => x.alone).map(row) }])} value={filter.market ?? []} onChange={(market) => set({ market })} empty={filter.sport?.length ? `No bets on ${pick} yet` : "Nothing recorded yet"} />
  </>;
}
/** Every field that narrows bets. */
export function FilterFields({ filter, set, options }: Part) {
  const num = (key: "oddsMin" | "oddsMax" | "stakeMin" | "stakeMax", label: string) => <Field label={label}><Num defaultValue={filter[key] ?? ""} key={`${key}-${filter[key] ?? ""}`}
    onBlur={(e) => { const v = e.target.value.trim().replace(",", "."), n = Number(v); set({ [key]: v && Number.isFinite(n) && n >= 0 ? n : undefined }); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></Field>;
  const flag = (key: "live" | "freebet" | "hasClosing", label: string, yes: string, no: string) => <Field label={label}><Select value={filter[key] ?? ""} options={[["", "Any"], ["1", yes], ["0", no]]} onChange={(v) => set({ [key]: (v || undefined) as "0" | "1" | undefined })} /></Field>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <MultiSelect label="Bookmaker" options={byId(options.bookmakers)} value={(filter.bookmaker ?? []).map(String)} onChange={(v) => set({ bookmaker: v.map(Number) })} />
        <MultiSelect label="Bankroll" options={byId(options.bankrolls)} value={(filter.bankroll ?? []).map(String)} onChange={(v) => set({ bankroll: v.map(Number) })} />
        <SportFilters filter={filter} set={set} options={options} />
        <MultiSelect label="Country" options={named(options.country)} value={filter.country ?? []} onChange={(country) => set({ country })} />
        <MultiSelect label="Bet type" options={BET_TYPES.map((t) => [t, TYPE_LABEL[t]] as const)} value={filter.type ?? []} onChange={(v) => set({ type: v as Filter["type"] })} />
        <MultiSelect label="Result" options={STATUS_CHOICES} value={filter.status ?? []} onChange={(v) => set({ status: v as Filter["status"] })} />
        <MultiSelect label="Tipster" options={named(options.tipster)} value={filter.tipster ?? []} onChange={(tipster) => set({ tipster })} />
        <MultiSelect label="Category" options={named(options.category)} value={filter.category ?? []} onChange={(category) => set({ category })} />
        <MultiSelect label="Tag" options={named(options.tags)} value={filter.tag ?? []} onChange={(tag) => set({ tag })} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {num("oddsMin", "Odds from")}{num("oddsMax", "Odds to")}{num("stakeMin", "Stake from")}{num("stakeMax", "Stake to")}
        {flag("live", "Timing", "Live", "Prematch")}{flag("freebet", "Free bet", "Free bets", "Real money")}{(options.priced || filter.hasClosing) && flag("hasClosing", "Closing odds", "Recorded", "Missing")}
        <Field label="Over or under"><Select value={filter.line ?? ""} options={[["", "Any"], ["over", "Over"], ["under", "Under"]]} onChange={(v) => set({ line: (v || undefined) as Filter["line"] })} /></Field>
        <Field label="Side"><Select value={filter.side ?? ""} options={[["", "Any"], ["back", "Back"], ["lay", "Lay"]]} onChange={(v) => set({ side: (v || undefined) as Filter["side"] })} /></Field>
      </div>
    </div>
  );
}
const NOT_COUNTED = new Set(["range", "from", "to", "q"]);
export const activeCount = (f: Filter) => Object.entries(f).filter(([k, v]) => !NOT_COUNTED.has(k) && (Array.isArray(v) ? v.length : v !== undefined)).length;

export function FilterBar({ children }: { children?: React.ReactNode }) {
  const { filter, query, set, replace } = useFilter(), options = useOptions(), refresh = useRefresh(), [act] = useAction();
  const [more, setMore] = useState(false), [name, setName] = useState("");
  const range = filter.range ?? (filter.from || filter.to ? "custom" : "all"), n = activeCount(filter);
  if (!options) return <div className="h-11" />;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select look="button" aria-label="Date range" className={range === "all" ? "" : "border-ink"} value={range} options={RANGES} onChange={(v) => set(v === "all" ? { range: undefined, from: undefined, to: undefined } : { range: v, ...(v === "custom" ? {} : { from: undefined, to: undefined }) })} />
      {range === "custom" && <><Input type="date" aria-label="From" className="!w-38" value={filter.from ?? ""} onChange={(e) => set({ range: "custom", from: e.target.value || undefined })} /><Input type="date" aria-label="To" className="!w-38" value={filter.to ?? ""} onChange={(e) => set({ range: "custom", to: e.target.value || undefined })} /></>}
      <div className="hidden flex-wrap gap-2 sm:flex"><MultiSelect label="Bookmaker" options={byId(options.bookmakers)} value={(filter.bookmaker ?? []).map(String)} onChange={(v) => set({ bookmaker: v.map(Number) })} />
        <SportFilters filter={filter} set={set} options={options} /></div>
      <Button onClick={() => setMore(true)}><SlidersHorizontal size={14} />All filters{n > 0 && <span className="bg-action px-1.5 py-0.5 text-white">{n}</span>}</Button>
      {options.presets.length > 0 && <Menu label="Saved">{(close) => options.presets.map((p) => <div key={p.id} className="flex items-center"><button type="button" className={ROW} onClick={() => { replace(filterFromParams(new URLSearchParams(p.query))); close(); }}>{p.name}</button>
        {!VIEW_ONLY && <button type="button" aria-label={`Delete saved filter ${p.name}`} className="grid size-8 place-items-center text-faint hover:text-neg" onClick={() => act(async () => { await api(`/api/presets?id=${p.id}`, "DELETE"); await refresh(); }, "Saved filter deleted")}><X size={13} /></button>}</div>)}</Menu>}
      {(n > 0 || filter.q || range !== "all") && <Button variant="ghost" onClick={() => replace({})}>Reset</Button>}
      {children}
      {more && <Dialog wide title="Filters" onClose={() => setMore(false)} footer={<><Button variant="ghost" onClick={() => replace({})}>Reset</Button><Button variant="primary" onClick={() => setMore(false)}>Done</Button></>}>
        <div className="min-h-[340px]"><FilterFields filter={filter} set={set} options={options} />
          {!VIEW_ONLY && <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
            <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api("/api/presets", "POST", { name, query }); setName(""); await refresh(); }, "Filter saved"); }}><Field label="Save these filters as" className="flex-1"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field><Button type="submit" disabled={!name.trim()}>Save</Button></form>
          </div>}</div>
      </Dialog>}
    </div>
  );
}
