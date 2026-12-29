"use client";
import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { Reveal } from "./motion";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "default" | "ghost" | "danger";
export function Button({ variant = "default", className, busy, children, ...p }: ComponentProps<"button"> & { variant?: Variant; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined}
      className={cx("inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap caps disabled:opacity-50 max-sm:h-12",
        variant === "primary" ? "bg-action px-6 text-white hover:bg-action-active" : "px-5", variant === "default" && "border border-field hover:border-ink hover:bg-ink hover:text-bg",
        variant === "ghost" && "text-ink hover:bg-raised", variant === "danger" && "border border-neg/50 text-neg hover:bg-neg/10", className)}>
      {children}
    </button>
  );
}
export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block min-w-0", className)}>
      <span className="mb-1.5 block text-[13px] text-dim">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-neg">{error}</span> : hint ? <span className="mt-1 block text-xs text-faint">{hint}</span> : null}
    </label>
  );
}
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input autoComplete="off" {...p} className={cx("control", className)} />;
export const Num = (p: ComponentProps<"input">) => <Input inputMode="decimal" {...p} />;
export function Check({ label, ...p }: ComponentProps<"input"> & { label: ReactNode }) {
  return <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" {...p} />{label}</label>;
}

export function Panel({ title, note, actions, children, className, flush }: { title?: ReactNode; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <Reveal as="section" kind="rule" className={cx("min-w-0", className)}>
      {(title || actions) && (
        <header className={cx("flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-5", flush ? "pb-3" : "pb-5")}>
          <div className="min-w-0"><h2 className="disp text-xl">{title}</h2>{note && <p className="mt-1.5 max-w-2xl text-sm text-faint">{note}</p>}</div>
          {actions}
        </header>
      )}
      <div className={!title && !actions && !flush ? "pt-5" : ""}>{children}</div>
    </Reveal>
  );
}
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full gap-5 overflow-x-auto no-bar">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={cx("h-9 whitespace-nowrap border-b-2 text-sm font-medium max-sm:h-11", value === v ? "border-action text-ink" : "border-transparent text-faint hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}
export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return (
    <div role="tablist" className="relative flex gap-7 overflow-x-auto overflow-y-hidden border-b border-line no-bar">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} onClick={() => onChange(v)}
          className={cx("-mb-px h-10 whitespace-nowrap border-b-2 caps max-sm:h-12", value === v ? "border-action text-ink" : "border-transparent text-dim hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}
/** `line` colours the edge along the top, which is otherwise the red of the site.
 *  The window is a plain scrolling block and its title and buttons stick to the edges. As a flex column, Safari on some Macs gave the part between them no height. */
export function Dialog({ title, onClose, children, footer, wide, line }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; line?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) { d.showModal(); d.querySelector<HTMLElement>("[data-body] :is(input:not([type=checkbox]), [role=combobox], textarea)")?.focus(); } return () => d?.close(); }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-label={title} style={line ? { borderTopColor: line } : undefined}
      className={cx("scroll-thin m-auto max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] scroll-py-20 overflow-x-hidden overflow-y-auto overscroll-contain border-t-2 border-t-action bg-panel p-0 text-ink transition-[border-color] duration-300", wide ? "max-w-3xl" : "max-w-md")}>
      <header className="sticky top-0 z-10 flex items-center justify-between bg-panel py-5 pr-4 pl-7"><h2 className="disp text-xl">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center text-dim hover:bg-raised hover:text-ink max-sm:size-12"><X size={17} /></button></header>
      <div data-body className="px-7 pt-1 pb-6">{children}</div>
      {footer && <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-panel px-7 py-4">{footer}</footer>}
    </dialog>
  );
}
/** An amount in the wide lettering. The part after the decimal point is paler, never smaller, so that columns line up. */
export function Figure({ children, className }: { children: string; className?: string }) {
  const at = children.search(/\.\d/);
  return <span className={cx("figure whitespace-nowrap", className)}>{at < 0 ? children : <>{children.slice(0, at)}<span className="opacity-60">{children.slice(at)}</span></>}</span>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="grid min-h-32 place-content-center justify-items-center gap-3 px-4 py-10 text-center"><p className="disp text-lg">{title}</p>{children && <div className="max-w-md text-sm text-dim">{children}</div>}</div>;
}
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx("animate-pulse bg-raised", className)} />;
export function Loading({ error, retry }: { error?: { message: string }; retry?: () => void }) {
  if (error) return <Empty title="This couldn't be loaded"><p className="mb-3">{error.message}</p>{retry && <Button onClick={retry}>Try again</Button>}</Empty>;
  return <div role="status" aria-label="Loading" className="space-y-3"><Skeleton className="h-64" /><Skeleton className="h-40" /></div>;
}

/** The line and the amount are green for money won, red for money lost and amber when something went wrong. */
export type Note = { text: string; detail?: string; amount?: string; tone?: "win" | "loss" | "plain" | "problem" };
type Sent = Note & { id: number; leaving?: boolean };
const ToastContext = createContext<(note: Note) => void>(() => {});
export const useToast = () => useContext(ToastContext);
/** Messages come out from under the top bar and look like a part of it. A new one takes the place of the last, except that a problem stays until it was seen. */
export function Toaster({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Sent[]>([]), home = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null);
  const drop = useCallback((id: number) => {
    setItems((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setItems((t) => t.filter((x) => x.id !== id)), 260);
  }, []);
  const push = useCallback((note: Note) => setItems((t) => [...t.filter((x) => x.tone === "problem" && x.detail !== note.detail).slice(-1), { ...note, id: Date.now() + Math.random() }]), []);
  // An open dialog makes the rest of the page unreachable, so while there is one the messages live inside it.
  useLayoutEffect(() => {
    const el = box.current, base = home.current; if (!el || !base) return;
    const put = () => { const to = [...document.querySelectorAll("dialog[open]")].at(-1) ?? base; if (el.parentElement !== to) to.append(el); if (el.isConnected && !el.matches(":popover-open")) el.showPopover(); };
    if (!items.length) { if (el.isConnected && el.matches(":popover-open")) el.hidePopover(); return; }
    put();
    const dialog = el.closest("dialog"); dialog?.addEventListener("close", put);
    return () => dialog?.removeEventListener("close", put);
  }, [items]);
  return <ToastContext.Provider value={push}>{children}
    <div ref={home}><div ref={box} popover="manual" data-theme="dark" className="messages">{items.map((t) => <Message key={t.tone === "problem" ? t.id : "latest"} note={t} onDrop={drop} />)}</div></div></ToastContext.Provider>;
}
/** Leaves when its line has run out, which waits while it is pointed at or focused. */
function Message({ note: t, onDrop }: { note: Sent; onDrop: (id: number) => void }) {
  const [held, setHeld] = useState(false), ms = t.tone === "problem" ? 9000 : t.amount ? 5500 : 3500;
  useEffect(() => { if (held) return; const timer = setTimeout(() => onDrop(t.id), ms); return () => clearTimeout(timer); }, [held, ms, onDrop, t.id]);
  return <div role={t.tone === "problem" ? "alert" : "status"} data-tone={t.tone ?? "plain"} data-leaving={t.leaving || undefined} className="message gutter" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    <div key={t.id} className="message-text flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 sm:flex-nowrap"><i aria-hidden className="h-[3px] w-6 shrink-0 bg-(--edge)" />
      <p className="disp shrink-0 text-[21px] leading-7">{t.text}</p>{t.amount && <p className="disp shrink-0 text-[21px] leading-7 whitespace-nowrap text-(--tone)">{t.amount}</p>}
      {t.detail && <p className={cx("min-w-0 text-[15px] text-dim max-sm:basis-full sm:ml-3", t.tone !== "problem" && "truncate")}>{t.detail}</p>}</div>
    <button type="button" aria-label="Dismiss" onClick={() => onDrop(t.id)} className="-mr-2.5 grid size-9 shrink-0 place-items-center text-dim hover:text-ink max-sm:-mr-3 max-sm:size-11"><X size={18} /></button>
    <i key={`${t.id}-${held}`} aria-hidden className="message-line" style={held ? { animation: "none" } : { animationDuration: `${ms}ms` }} />
  </div>;
}
/** Runs an action, shows its error in place of failing silently, and reports whether it worked. */
export function useAction() {
  const toast = useToast(), [busy, setBusy] = useState(false);
  const act = useCallback(async <T,>(fn: () => Promise<T>, done?: string | ((result: T) => Note)) => {
    setBusy(true);
    try { const result = await fn(); if (done) toast(typeof done === "string" ? { text: done } : done(result)); return true; } catch (e) { toast({ text: "That didn't work", detail: (e as Error).message, tone: "problem" }); return false; } finally { setBusy(false); }
  }, [toast]);
  return [act, busy] as const;
}
export function Confirm({ title, children, action, onConfirm, onClose, busy }: { title: string; children: ReactNode; action: string; onConfirm: () => void; onClose: () => void; busy?: boolean }) {
  return <Dialog title={title} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" busy={busy} onClick={onConfirm}>{action}</Button></>}><div className="text-sm text-dim">{children}</div></Dialog>;
}
/** The page's own buttons, shown beside the page title that the shell draws. */
export const PageActionsSlot = createContext<HTMLElement | null>(null);
export function PageActions({ children }: { children: ReactNode }) {
  const slot = useContext(PageActionsSlot);
  return slot && createPortal(children, slot);
}
