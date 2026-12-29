"use client";
import { LogOut, Menu as MenuIcon, Moon, Plus, RefreshCw, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BetView } from "@/lib/server/bets";
import { APP, VIEW_ONLY } from "@/lib/brand";
import { api, useApi, useOptions, useRefresh } from "./api";
import { BetForm } from "./bet-form";
import { SyncDialog, type SyncStatus } from "./sync-dialog";
import { Wordmark } from "./logo";
import { Title } from "./motion";
import { useFormat } from "./format";
import { Button, cx, PageActionsSlot, Toaster, useAction } from "./ui";
import { filterFromParams, filterToParams } from "@/lib/filters";

const PAGES = [["/", "Overview"], ["/bets", "Bets"], ["/analytics", "Analytics"], ["/bankrolls", "Bankrolls"], ["/bookmakers", "Bookmakers"], ["/hedge", "Hedge"], ["/settings", "Settings"]] as const;
const NAV = VIEW_ONLY ? PAGES.filter(([href]) => href !== "/bankrolls" && href !== "/settings") : PAGES;
const FILTERED = new Set(["/", "/bets", "/analytics"]);
const Actions = createContext<{ editBet: (b?: BetView) => void; openSync: (() => void) | null }>({ editBet: () => {}, openSync: null });
export const useShell = () => useContext(Actions);
/** `canSync` is false where the reader for bookmaker accounts is missing. Everything about syncing is hidden then. */
export function Shell({ canSync = !VIEW_ONLY, children }: { canSync?: boolean; children: ReactNode }) { return <Toaster><Inner canSync={canSync}>{children}</Inner></Toaster>; }

function Inner({ canSync, children }: { canSync: boolean; children: ReactNode }) {
  const path = usePathname(), params = useSearchParams(), options = useOptions(), refresh = useRefresh(), [act, busy] = useAction();
  const [open, setOpen] = useState(false), [form, setForm] = useState<{ bet?: BetView } | null>(null), [sync, setSync] = useState(false), [slot, setSlot] = useState<HTMLElement | null>(null), [top, setTop] = useState(true);
  const { data: status } = useApi<SyncStatus>(canSync ? "/api/sync" : null, 0), { data: published } = useApi<{ at: number }>(VIEW_ONLY ? "/api/published" : null), f = useFormat();
  const updated = published && `Updated ${f.dateTime(published.at)}`;
  const editBet = useCallback((bet?: BetView) => { if (!VIEW_ONLY) setForm({ bet }); }, []), openSync = useMemo(() => (canSync ? () => setSync(true) : null), [canSync]);
  const actions = useMemo(() => ({ editBet, openSync }), [editBet, openSync]);
  // The chosen filters follow the user between the pages that use them.
  const carried = useMemo(() => { try { return filterToParams(filterFromParams(new URLSearchParams(params))).toString(); } catch { return ""; } }, [params]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      if (VIEW_ONLY || e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input,textarea,select,dialog,[contenteditable]")) return;
      e.preventDefault(); editBet();
    };
    const scroll = () => setTop(scrollY < 40);
    scroll(); addEventListener("keydown", key); addEventListener("scroll", scroll, { passive: true });
    return () => { removeEventListener("keydown", key); removeEventListener("scroll", scroll); };
  }, [editBet]);
  useEffect(() => { document.documentElement.style.overflow = open ? "hidden" : ""; return () => { document.documentElement.style.overflow = ""; }; }, [open]);
  const running = !!status?.job?.running, waiting = running && status!.job!.sources.some((s) => s.state === "login"), syncLabel = waiting ? "Sign-in needed" : running ? "Syncing" : "Sync bets";
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href)), title = path === "/bets/import" ? "Import bets" : NAV.find(([href]) => isActive(href))?.[1], home = path === "/" && !!options?.betCount;
  const to = (href: string) => (FILTERED.has(href) && carried ? `${href}?${carried}` : href);
  const dark = options?.settings.theme === "dark", icon = "grid size-11 place-items-center text-dim hover:text-ink";
  const signOut = () => act(async () => { await api("/api/auth", "POST", { action: "signout" }); location.assign("/login"); });
  const setTheme = () => act(async () => { const theme = dark ? "light" : "dark"; await api("/api/settings", "PUT", { theme }); document.documentElement.dataset.theme = theme; await refresh(); });
  return (
    <Actions.Provider value={actions}><PageActionsSlot.Provider value={slot}>
      <a href="#main" className="sr-only z-50 bg-action px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to the page</a>
      <header data-theme="dark" className={cx("sticky top-0 z-30 transition-colors duration-300", home && top && !open ? "bg-transparent" : "bg-bg")}>
        <div className="gutter flex h-16 items-center gap-6 xl:gap-10">
          <Link href={to("/")} onClick={() => setOpen(false)} aria-label={`${APP}, overview`} className="flex"><Wordmark /></Link>
          <Nav active={NAV.findIndex(([href]) => isActive(href))} to={to} />
          <div className="ml-auto flex items-center">
            {updated && <span className="px-3 text-sm whitespace-nowrap text-faint max-[1100px]:hidden">{updated}</span>}
            {openSync && <button type="button" onClick={openSync} title={syncLabel} aria-label={syncLabel} className={cx("flex h-11 items-center gap-2 px-3 text-sm font-medium max-sm:hidden", waiting ? "text-warn" : "text-dim hover:text-ink")}><RefreshCw size={15} className={running && !waiting ? "animate-spin" : ""} /><span className="hidden xl:inline">{syncLabel}</span></button>}
            <button type="button" aria-label={dark ? "Use the light theme" : "Use the dark theme"} title={dark ? "Light theme" : "Dark theme"} disabled={!options || busy} onClick={setTheme} className={cx(icon, "max-[1100px]:hidden")}>{dark ? <Sun size={16} /> : <Moon size={16} />}</button>
            {!VIEW_ONLY && <button type="button" aria-label="Sign out" title={options ? `Sign out ${options.email}` : "Sign out"} onClick={signOut} className={cx(icon, "max-[1100px]:hidden")}><LogOut size={16} /></button>}
            {!VIEW_ONLY && <Button variant="primary" onClick={() => editBet()} title="Shortcut: N" aria-label="Add bet" className="ml-2 !h-10 max-sm:!px-3"><Plus size={15} /><span className="max-sm:hidden">Add bet</span></Button>}
            <button type="button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)} className={cx(icon, "ml-1 min-[1100px]:hidden")}>{open ? <X size={22} /> : <MenuIcon size={22} />}</button>
          </div>
        </div>
        <i aria-hidden className={cx("scrolled absolute inset-x-0 bottom-0 h-0.5 bg-action", open && "hidden")} />
        {open && <nav aria-label="Main" className="gutter absolute inset-x-0 top-16 flex h-[calc(100dvh-64px)] flex-col overflow-y-auto bg-bg pt-6 pb-8 min-[1100px]:hidden">
          {NAV.map(([href, label], i) => <Link key={href} href={to(href)} onClick={() => setOpen(false)} aria-current={isActive(href) ? "page" : undefined} style={{ "--wait": `${i * 45}ms` } as React.CSSProperties} className={cx("arrive disp flex min-h-14 items-center gap-4 text-[34px]", isActive(href) ? "text-ink" : "text-dim")}>{isActive(href) && <i aria-hidden className="h-1 w-8 bg-action" />}{label}</Link>)}
          <div className="mt-auto flex flex-wrap gap-2 pt-8">{openSync && <Button onClick={() => { setOpen(false); openSync(); }}><RefreshCw size={14} />{syncLabel}</Button>}<Button variant="ghost" onClick={setTheme}>{dark ? "Light theme" : "Dark theme"}</Button>{!VIEW_ONLY && <Button variant="ghost" onClick={signOut}>Sign out</Button>}</div>{updated && <p className="mt-4 text-sm text-faint">{updated}</p>}</nav>}
      </header>
      <main id="main" key={path} className={cx("overflow-x-clip", !home && "gutter space-y-8 pt-8 pb-32 sm:pt-12")}>
        <div className={home ? "sr-only" : "relative z-20 flex flex-wrap items-end justify-between gap-x-8 gap-y-5"}>
          <Title as="h1" text={title ?? ""} className="text-title" />
          <div ref={setSlot} className="flex flex-wrap items-center gap-2 empty:hidden" />
        </div>
        {options?.demo && !home && <DemoNote />}
        {children}
      </main>
      {form && options && <BetForm key={form.bet?.id ?? "new"} bet={form.bet} options={options} onClose={() => setForm(null)} />}
      {sync && options && <SyncDialog options={options} onClose={() => setSync(false)} />}
    </PageActionsSlot.Provider></Actions.Provider>
  );
}
export function DemoNote({ className }: { className?: string }) {
  const [act, busy] = useAction(), refresh = useRefresh();
  return <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-dim", className)}><span>Demo data is included in these numbers. None of it is real.</span><button type="button" disabled={busy} className="link" onClick={() => act(async () => { await api("/api/demo", "DELETE"); await refresh(); }, "Demo data removed")}>Remove demo data</button></div>;
}
/** The main links, with one red line that slides to the current page. */
function Nav({ active, to }: { active: number; to: (href: string) => string }) {
  const nav = useRef<HTMLElement>(null), line = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const move = () => { const a = nav.current?.querySelectorAll("a")[active], l = line.current; if (!l) return; l.style.opacity = a ? "1" : "0"; if (a) { l.style.translate = `${a.offsetLeft}px 0`; l.style.width = `${a.offsetWidth}px`; } };
    move(); void document.fonts.ready.then(move); addEventListener("resize", move); return () => removeEventListener("resize", move);
  }, [active]);
  return <nav ref={nav} aria-label="Main" className="relative hidden h-16 items-center gap-5 min-[1100px]:flex xl:gap-7">{NAV.map(([href, label], i) => <Link key={href} href={to(href)} aria-current={i === active ? "page" : undefined} className={cx("flex h-16 items-center text-sm font-medium transition-colors", i === active ? "text-ink" : "text-dim hover:text-ink")}>{label}</Link>)}
    <i ref={line} aria-hidden className="absolute bottom-0 left-0 z-10 h-0.5 bg-action transition-[translate,width] duration-500 ease-drive" /></nav>;
}
