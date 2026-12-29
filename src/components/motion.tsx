"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (fn: () => void) => { const m = matchMedia(QUERY); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); };
export const useStill = () => useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches, () => true);

/** Calls back once, the first time the element is on screen. */
export function useSeen<T extends Element>(onSeen: (el: T) => void) {
  const fn = useRef(onSeen);
  useEffect(() => { fn.current = onSeen; });
  return useCallback((el: T | null) => {
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn.current(el); } }, { rootMargin: "0px 0px -7% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
}
/** Plays one entrance from globals.css the first time it is scrolled to. */
export function Reveal({ kind = "rise", as: Tag = "div", wait, className = "", style, children, ...rest }: { kind?: "rise" | "wipe" | "stand" | "rule" | "group"; as?: "div" | "li" | "section" | "tr" | "header"; wait?: number; className?: string; style?: CSSProperties; children?: ReactNode; title?: string; id?: string }) {
  // The attribute is React state, not a direct edit, so a later render can't hide the content again.
  const [seen, setSeen] = useState(false), ref = useSeen<HTMLElement>(() => setSeen(true));
  return <Tag ref={ref as never} data-in={seen ? "" : undefined} className={`${kind === "group" ? "" : kind} ${className}`} style={{ ...style, ...(wait ? { "--wait": `${wait}ms` } : {}) } as CSSProperties} {...rest}>{children}</Tag>;
}
/** A heading whose words rise into place one after another, from behind the line they stand on. A line break in the text is kept. */
export function Title({ text, as: Tag = "h2", className = "" }: { text: string; as?: "h1" | "h2"; className?: string }) {
  const [seen, setSeen] = useState(false), ref = useSeen<HTMLElement>(() => setSeen(true)), words = text.split(/( |\n)/);
  return <Tag ref={ref as never} data-in={seen ? "" : undefined} className={`lift disp ${className}`}>{words.map((w, i) => w === " " ? " " : w === "\n" ? <br key={i} /> : <span key={i}><span style={{ "--i": i / 2 } as CSSProperties}>{w}</span></span>)}</Tag>;
}
/** Counts up to a figure when it is first seen. Screen readers only get the final one. */
export function CountUp({ value, show, className }: { value: number | null | undefined; show: (v: number | null | undefined) => string; className?: string }) {
  const still = useStill(), out = useRef<HTMLSpanElement>(null), from = useRef(0), frame = useRef(0), [seen, setSeen] = useState(false), ref = useSeen<HTMLSpanElement>(() => setSeen(true));
  const text = show(value), format = useRef(show);
  useEffect(() => { format.current = show; });
  useEffect(() => {
    const el = out.current;
    if (!el || !seen || still || value === null || value === undefined) return;
    const a = from.current, t0 = performance.now();
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 1100), v = a + (value - a) * (1 - (1 - p) ** 4); from.current = v; el.textContent = format.current(p === 1 ? value : v); if (p < 1) frame.current = requestAnimationFrame(step); };
    frame.current = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame.current); el.textContent = format.current(value); };
  }, [value, seen, still]);
  return <span ref={ref} className={className}><span className="sr-only">{text}</span><span ref={out} aria-hidden>{text}</span></span>;
}
/** Reports how far an element has been scrolled through, from 0 at its top to 1 at its end, once per frame. */
export function useProgress(onChange: (p: number) => void) {
  const ref = useRef<HTMLElement>(null), fn = useRef(onChange);
  useEffect(() => { fn.current = onChange; });
  useEffect(() => {
    let frame = 0;
    const read = () => { frame = 0; const el = ref.current; if (!el) return; const r = el.getBoundingClientRect(), room = r.height - innerHeight; fn.current(room > 0 ? Math.min(1, Math.max(0, -r.top / room)) : 0); };
    const ask = () => { frame ||= requestAnimationFrame(read); };
    ask(); addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask);
    return () => { cancelAnimationFrame(frame); removeEventListener("scroll", ask); removeEventListener("resize", ask); };
  }, []);
  return ref;
}
