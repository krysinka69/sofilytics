"use client";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import type { Trail as Scene } from "./trail-scene";
import { useStill } from "./motion";

/** Draws the light trail behind its parent's content. Without WebGL it falls back to a plain line. */
export function Trail({ values, marks, scene, className = "" }: { values: number[]; marks?: number[]; scene?: RefObject<Scene | null>; className?: string }) {
  const still = useStill(), host = useRef<HTMLDivElement>(null), key = values.length + ":" + values.at(-1) + ":" + (marks ?? []).join();
  const data = useRef({ values, marks });
  useEffect(() => { data.current = { values, marks }; });
  const flat = useMemo(() => { const lo = Math.min(0, ...values), hi = Math.max(0, ...values); return values.map((v, i) => `${((i / Math.max(1, values.length - 1)) * 1000).toFixed(1)},${(280 - ((v - lo) / (hi - lo || 1)) * 200).toFixed(1)}`).join(" "); }, [values]);
  useEffect(() => {
    const box = host.current; if (!box) return;
    let live: Scene | null = null, gone = false, seen = false;
    // A canvas can't be reused once its context is released, so each run gets a new one.
    const canvas = document.createElement("canvas"); canvas.className = "absolute inset-0 size-full"; canvas.setAttribute("aria-hidden", "true");
    const set = () => live?.running(seen && !document.hidden);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; set(); }), ro = new ResizeObserver(() => live?.resize());
    void import("./trail-scene").then(({ createTrail }) => {
      if (gone) return;
      box.append(canvas);
      try { live = createTrail(canvas, data.current.values, { marks: data.current.marks, still, low: innerWidth < 700 }); } catch { canvas.remove(); return; }
      box.dataset.lit = ""; if (scene) scene.current = live;
      io.observe(box); ro.observe(box); const headline = box.closest("section")?.querySelector("[data-headline]"); for (const e of [headline, headline?.previousElementSibling]) if (e) ro.observe(e); document.addEventListener("visibilitychange", set);
    });
    return () => { gone = true; io.disconnect(); ro.disconnect(); document.removeEventListener("visibilitychange", set); live?.dispose(); canvas.remove(); delete box.dataset.lit; if (scene) scene.current = null; };
  }, [key, still, scene]);
  return <div ref={host} aria-hidden className={`group/trail absolute inset-0 overflow-hidden ${className}`}><svg viewBox="0 0 1000 300" preserveAspectRatio="none" className="absolute inset-x-0 bottom-[12%] h-1/2 w-full group-data-lit/trail:hidden"><polyline points={flat} fill="none" stroke="#da291c" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg></div>;
}
