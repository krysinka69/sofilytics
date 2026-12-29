"use client";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent as Key, type ReactNode, type RefObject } from "react";
import { Button, cx, Input } from "./ui";

export const ROW = "flex min-h-10 w-full cursor-pointer items-center gap-2.5 px-3 text-left text-sm text-dim hover:bg-raised hover:text-ink max-sm:min-h-12";

/** A panel in the browser's top layer, so neither a dialog nor a scrolling box can cut it off.
    It follows its anchor, opens upwards when there is no room below, and closes on Escape, a click elsewhere or when focus moves on. */
type PopoverProps = ComponentProps<"div"> & { anchor: RefObject<HTMLElement | null>; onClose: () => void; align?: "left" | "right" };
/** Once closed, it stays for a moment with what it last showed, so that it can fade. */
function Popover({ open, children, ...p }: PopoverProps & { open: boolean }) {
  const [kept, setKept] = useState<ReactNode>(null);
  if (open && kept !== children) setKept(children);
  useEffect(() => { if (open || kept === null) return; const t = setTimeout(() => setKept(null), 150); return () => clearTimeout(t); }, [open, kept]);
  return kept === null ? null : <Panel {...p} leaving={!open}>{kept}</Panel>;
}
function Panel({ anchor, onClose, align = "left", leaving, className, style, children, ...rest }: PopoverProps & { leaving: boolean }) {
  const ref = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useLayoutEffect(() => { const el = ref.current; el?.showPopover(); return () => { if (el?.matches(":popover-open")) el.hidePopover(); }; }, []);
  useLayoutEffect(() => {
    const el = ref.current, box = body.current, a = anchor.current;
    if (!el || !box || !a || leaving) return;
    const place = () => {
      const r = a.getBoundingClientRect(), width = document.documentElement.clientWidth, below = innerHeight - r.bottom - 12, above = r.top - 12;
      if (r.bottom < 0 || r.top > innerHeight) return close.current();
      box.style.minWidth = `${r.width}px`; box.style.maxHeight = "424px";
      const up = el.offsetHeight > below && above > below;
      box.style.maxHeight = `${Math.min(424, up ? above : below)}px`; el.toggleAttribute("data-up", up);
      const x = align === "right" ? r.right - el.offsetWidth : r.left;
      el.style.left = `${Math.max(8, Math.min(x, width - el.offsetWidth - 8))}px`; el.style.top = `${up ? r.top - el.offsetHeight - 4 : r.bottom + 4}px`;
    };
    const outside = (t: EventTarget | null) => !el.contains(t as Node) && !a.contains(t as Node);
    const away = (e: Event) => { if (outside(e.target)) close.current(); };
    // Pressing on something that can't take focus hands it to the dialog around the menu, which isn't leaving it.
    const left = (e: Event) => { if (!(e.target as Node).contains(el)) away(e); };
    const scroll = (e: Event) => { if (!el.contains(e.target as Node)) place(); };
    // Caught first, so that Escape closes only the menu and not the dialog around it.
    const key = (e: KeyboardEvent) => { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); close.current(); a.focus(); };
    place();
    const sizes = new ResizeObserver(place); sizes.observe(box);
    document.addEventListener("pointerdown", away, true); document.addEventListener("focusin", left); document.addEventListener("keydown", key, true);
    document.addEventListener("scroll", scroll, true); addEventListener("resize", place);
    return () => {
      sizes.disconnect(); document.removeEventListener("pointerdown", away, true); document.removeEventListener("focusin", left); document.removeEventListener("keydown", key, true);
      document.removeEventListener("scroll", scroll, true); removeEventListener("resize", place);
    };
  }, [anchor, align, leaving]);
  return <div {...rest} ref={ref} popover="manual" inert={leaving} data-leaving={leaving || undefined} className="menu fixed inset-auto m-0 overflow-visible border-0 bg-transparent p-0 text-ink"><i aria-hidden className="menu-shadow absolute inset-0" />
    <div ref={body} style={style} className={cx("menu-in scroll-thin relative max-w-[min(380px,calc(100vw-16px))] overflow-y-auto border border-field bg-panel", className)}>{children}</div></div>;
}

/** A value, its name, and optionally a mark shown before it and a colour that takes the place of the red one. */
export type Choice = readonly [value: string, label: string, mark?: ReactNode, color?: string];
const Rows = ({ id, items, at, value, onAt, onPick }: { id: string; items: readonly Choice[]; at: number; value?: string; onAt: (i: number) => void; onPick: (i: number) => void }) => <div role="listbox" id={id} onMouseDown={(e) => e.preventDefault()} className="py-1">{items.map(([v, label, mark, color], i) => (
  <div key={v} id={`${id}-${i}`} role="option" aria-selected={v === value} ref={i === at ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined} style={color ? { "--mark": color } as CSSProperties : undefined} onPointerMove={() => { if (i !== at) onAt(i); }} onClick={() => onPick(i)}
    className={cx("relative flex min-h-10 cursor-pointer items-center gap-2.5 px-4 text-sm max-sm:min-h-12", i === at && "bg-raised", v === value ? "font-medium text-ink before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-(--mark,var(--color-action))" : i === at ? "text-ink" : "text-dim")}>{mark}<span className="truncate">{label}</span></div>))}
  {!items.length && <p className="px-4 py-2.5 text-sm text-faint">No match</p>}</div>;

/** One choice from a list. Works like a system dropdown: arrows, Home, End, Enter, and typing the start of a name. */
export function Select({ value, options, onChange, look = "field", align, disabled, className, children, "aria-label": label }: { value: string; options: readonly Choice[]; onChange: (v: string) => void; look?: "field" | "button" | "plain" | "bare"; align?: "left" | "right"; disabled?: boolean; className?: string; children?: ReactNode; "aria-label"?: string }) {
  const id = useId(), anchor = useRef<HTMLButtonElement>(null), typed = useRef({ text: "", time: 0 });
  const [open, setOpen] = useState(false), [at, setAt] = useState(0), [q, setQ] = useState("");
  const search = options.length > 12, shown = q ? options.filter((o) => o[1].toLowerCase().includes(q.toLowerCase())) : options, current = options.find((o) => o[0] === value);
  const show = () => { setQ(""); setAt(Math.max(0, options.findIndex((o) => o[0] === value))); setOpen(true); };
  const pick = (i: number) => { const o = shown[i]; if (!o) return; setOpen(false); anchor.current?.focus(); if (o[0] !== value) onChange(o[0]); };
  const jump = (e: Key) => {
    const now = e.timeStamp, text = (now - typed.current.time < 700 ? typed.current.text : "") + e.key.toLowerCase(); typed.current = { text, time: now };
    const i = options.findIndex((o) => o[1].toLowerCase().startsWith(text)); if (i >= 0) setAt(i);
  };
  const onKeyDown = (e: Key) => {
    const letter = e.key.length === 1 && e.key !== " " && !e.metaKey && !e.ctrlKey && !e.altKey;
    if (!open) { if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); show(); } else if (letter) { show(); jump(e); } return; }
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: shown.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); setAt(Math.max(0, Math.min(shown.length - 1, to))); }
    else if (e.key === "Enter" || (e.key === " " && !search)) { e.preventDefault(); pick(at); }
    else if (e.key === "Tab") setOpen(false);
    else if (letter && !search) jump(e);
  };
  const aria = { role: "combobox", "aria-expanded": open, "aria-controls": id, "aria-activedescendant": open ? `${id}-${at}` : undefined } as const;
  return <>
    <button ref={anchor} type="button" {...aria} aria-haspopup="listbox" aria-label={label} disabled={disabled} onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown} onKeyUp={(e) => { if (e.key === " ") e.preventDefault(); }}
      className={cx(look === "field" && "control flex items-center justify-between gap-2 text-left", look === "button" && "caps inline-flex h-11 shrink-0 items-center gap-2 border border-field px-5 whitespace-nowrap hover:border-ink hover:bg-ink hover:text-bg aria-expanded:border-ink aria-expanded:bg-ink aria-expanded:text-bg max-sm:h-12",
        look === "plain" && "inline-flex h-12 max-w-full items-center gap-2.5 text-base text-dim hover:text-ink aria-expanded:text-ink", look === "bare" && "group/bare inline-flex h-9 items-center gap-1.5", look === "field" && open && "!border-ink", "disabled:opacity-50", className)}>
      {children ?? <span className="flex min-w-0 items-center gap-2">{current?.[2]}<span className="truncate">{current?.[1] ?? "Choose"}</span></span>}
      <ChevronDown size={look === "button" ? 13 : 15} className={cx("shrink-0 transition-transform duration-300 ease-drive", open && "rotate-180", look === "bare" ? "text-faint opacity-0 max-sm:opacity-100 pointer-coarse:opacity-100 group-hover/bare:opacity-100 group-aria-expanded/bare:opacity-100" : "opacity-60")} />
    </button>
    {/* A click inside must not reach the label around the field, which would open the list again. */}
    <Popover open={open} anchor={anchor} align={align} onClose={() => setOpen(false)} onClick={(e) => e.preventDefault()} style={{ borderColor: shown[at]?.[3], transition: "border-color 160ms" }}>
      {search && <div className="sticky top-0 z-10 border-b border-line bg-panel p-1.5"><Input autoFocus {...aria} aria-label={`Search ${label ?? "the list"}`} placeholder="Search" value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={onKeyDown} className="!h-10" /></div>}
      <Rows id={id} items={shown} at={at} value={value} onAt={setAt} onPick={pick} />
    </Popover>
  </>;
}
/** Free text that suggests what was used before. */
export function Suggest({ options, value, onChange, ...p }: Omit<ComponentProps<"input">, "value" | "onChange"> & { options: string[]; value: string; onChange: (e: { target: { value: string } }) => void }) {
  const id = useId(), anchor = useRef<HTMLInputElement>(null), [open, setOpen] = useState(false), [at, setAt] = useState(-1);
  const q = value.trim().toLowerCase(), shown = options.filter((o) => o.toLowerCase().includes(q) && o !== value).slice(0, 50).map((o): Choice => [o, o]), showing = open && shown.length > 0;
  const pick = (i: number) => { setOpen(false); setAt(-1); onChange({ target: { value: shown[i][0] } }); anchor.current?.focus(); };
  return <>
    <Input {...p} ref={anchor} value={value} role="combobox" aria-expanded={showing} aria-controls={id} aria-autocomplete="list" aria-activedescendant={showing && at >= 0 ? `${id}-${at}` : undefined}
      onChange={(e) => { onChange(e); setAt(-1); setOpen(true); }} onClick={() => setOpen(true)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!showing) setOpen(true); else setAt(Math.max(-1, Math.min(shown.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))); }
        else if (e.key === "Enter" && showing && at >= 0) { e.preventDefault(); pick(at); } else if (e.key === "Tab") setOpen(false);
      }} />
    <Popover open={showing} anchor={anchor} onClose={() => setOpen(false)} onClick={(e) => e.preventDefault()}><Rows id={id} items={shown} at={at} onAt={setAt} onPick={pick} /></Popover>
  </>;
}
export function Menu({ label, children, badge, align = "left", className = "min-w-56" }: { label: ReactNode; children: (close: () => void) => ReactNode; badge?: number; align?: "left" | "right"; className?: string }) {
  const [open, setOpen] = useState(false), anchor = useRef<HTMLButtonElement>(null), close = () => setOpen(false);
  return <>
    <Button ref={anchor} aria-expanded={open} onClick={() => setOpen(!open)} className={cx("aria-expanded:border-ink aria-expanded:bg-ink aria-expanded:text-bg", badge ? "border-ink" : "")}>{label}{badge ? <span className="bg-action px-1.5 py-0.5 text-white">{badge}</span> : null}<ChevronDown size={13} className={cx("opacity-60 transition-transform duration-300 ease-drive", open && "rotate-180")} /></Button>
    <Popover open={open} anchor={anchor} align={align} onClose={close} className={cx("py-1", className)}>{open && children(close)}</Popover>
  </>;
}
const SearchBox = ({ label, value, onChange }: { label: string; value: string; onChange: (q: string) => void }) => <div className="sticky top-0 z-10 -mt-1 border-b border-line bg-panel p-1.5"><Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={`Search ${label.toLowerCase()}`} aria-label={`Search ${label.toLowerCase()}`} className="!h-10" /></div>;
/** Choices under a heading. `all` is one value that stands for the whole group, present and future. */
export interface Group { label: string; all?: string; rows: readonly Choice[] }
export interface Section { label: string; groups: Group[] }
/** A list with a section for each sport, of which only the opened one shows its choices. With a single section there is nothing to open. */
export function TreeSelect({ label, sections, value, onChange, empty }: { label: string; sections: Section[]; value: string[]; onChange: (v: string[]) => void; empty: string }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState<string | null>(null), [shown, setShown] = useState<Record<string, boolean>>({}), find = q.trim().toLowerCase(), hit = (s: string) => s.toLowerCase().includes(find);
  const has = new Set(value), single = sections.length === 1, size = sections.reduce((n, s) => n + s.groups.reduce((k, g) => k + g.rows.length, 0), 0);
  const inGroup = (g: Group) => (g.all && has.has(g.all) ? 1 : 0) + g.rows.filter((r) => has.has(r[0])).length, inSection = (s: Section) => new Set(s.groups.flatMap((g) => [g.all, ...g.rows.map((r) => r[0])]).filter((t) => t && has.has(t))).size;
  const found = !find ? sections : sections.map((s) => ({ ...s, groups: s.groups.map((g) => (g.all && hit(g.label) ? g : { ...g, rows: g.rows.filter((r) => hit(r[1])) })).filter((g) => g.rows.length) })).filter((s) => s.groups.length);
  const first = sections.find((s) => inSection(s))?.label ?? null, at = open ?? first;
  // One league can sit in two groups, "Top leagues" and "English leagues", and is ticked in both.
  const chosen = sections.flatMap((s) => s.groups).filter((g) => g.all && has.has(g.all)), covers = (t: string) => chosen.filter((g) => g.rows.some((r) => r[0] === t));
  const flipGroup = (g: Group) => onChange(has.has(g.all!) ? value.filter((x) => x !== g.all) : [...value.filter((x) => !g.rows.some((r) => r[0] === x)), g.all!]);
  // Taking one league out of a chosen group leaves its others chosen one by one.
  const flip = (t: string) => {
    const from = covers(t), rest = value.filter((x) => x !== t && !from.some((g) => g.all === x));
    onChange(from.length ? [...new Set([...rest, ...from.flatMap((g) => g.rows.map((r) => r[0])).filter((x) => x !== t)])] : has.has(t) ? rest : [...value, t]);
  };
  return <Menu label={label} badge={value.length || undefined} className="w-[340px]">{() => <>
    {size > 8 && <SearchBox label={label} value={q} onChange={setQ} />}
    {found.map((s) => { const on = single || !!find || at === s.label, n = inSection(s); return <div key={s.label} className={cx(!single && "border-b border-line last-of-type:border-0")}>
      {single ? null : find ? <p className="px-3 pt-3 pb-1 text-[13px] text-faint">{s.label}</p> : <button type="button" aria-expanded={on} onClick={() => setOpen(on ? "" : s.label)} className={cx("flex min-h-11 w-full items-center gap-2.5 px-3 text-left text-sm font-medium hover:bg-raised max-sm:min-h-12", on ? "text-ink" : "text-dim")}><span className="flex-1 truncate">{s.label}</span>{n > 0 && <span className="bg-action px-1.5 text-[11px] leading-5 font-semibold text-white">{n}</span>}<ChevronDown size={15} className={cx("shrink-0 opacity-60 transition-transform duration-300 ease-drive", on && "rotate-180")} /></button>}
      {on && <div className={cx(!single && !find && "pb-2")}>{s.groups.map((g, i) => { const key = `${s.label}/${g.label}`, wide = !g.all || !!find || (shown[key] ?? (i === 0 || inGroup(g) > 0)), whole = !!g.all && has.has(g.all); return <div key={g.label}>
        {g.all && <div className="flex items-center"><label className={cx(ROW, "min-w-0 flex-1 font-medium !text-ink")}><input type="checkbox" checked={whole} onChange={() => flipGroup(g)} /><span className="truncate">{g.label}</span></label>
          {!find && <button type="button" aria-expanded={wide} aria-label={`${wide ? "Hide" : "Show"} ${g.label}`} onClick={() => setShown({ ...shown, [key]: !wide })} className="grid size-10 shrink-0 place-items-center text-faint hover:text-ink max-sm:size-12"><ChevronDown size={14} className={cx("transition-transform duration-300 ease-drive", wide && "rotate-180")} /></button>}</div>}
        {wide && g.rows.map(([v, name]) => <label key={v} className={cx(ROW, g.all && "!pl-9")}><input type="checkbox" checked={has.has(v) || covers(v).length > 0} onChange={() => flip(v)} /><span className="truncate">{name}</span></label>)}</div>; })}</div>}</div>; })}
    {!found.length && <p className="px-3 py-2.5 text-sm text-faint">{sections.length ? "No match" : empty}</p>}
    {value.length > 0 && <button type="button" onClick={() => onChange([])} className={cx(ROW, "border-t border-line")}>Clear</button>}
  </>}</Menu>;
}
export function MultiSelect({ label, options, value, onChange }: { label: string; options: readonly Choice[]; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState(""), shown = options.filter((o) => o[1].toLowerCase().includes(q.toLowerCase())).slice(0, 200);
  return <Menu label={label} badge={value.length || undefined}>{() => <>
    {options.length > 8 && <SearchBox label={label} value={q} onChange={setQ} />}
    {shown.map(([v, name, mark]) => <label key={v} className={ROW}><input type="checkbox" checked={value.includes(v)} onChange={(e) => onChange(e.target.checked ? [...value, v] : value.filter((x) => x !== v))} />{mark}<span className="truncate">{name}</span></label>)}
    {!shown.length && <p className="px-3 py-2.5 text-sm text-faint">{options.length ? "No match" : "Nothing recorded yet"}</p>}
    {value.length > 0 && <button type="button" onClick={() => onChange([])} className={cx(ROW, "border-t border-line")}>Clear</button>}
  </>}</Menu>;
}
