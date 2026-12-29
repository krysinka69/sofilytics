import { APP } from "@/lib/brand";

/** A profit graph: up, a dip, and further up. Pointing at it draws the line again. */
export const Mark = ({ className = "" }: { className?: string }) => <svg aria-hidden viewBox="0 0 32 32" className={`[clip-path:inset(0_round_24%)] ${className}`}>
  <path d="M0 0H32V32H0Z" className="fill-action" /><path d="M-2 25L10 13.8L16.5 20L34 5V34H-2Z" fill="#8f1510" />
  <path d="M-2 25L10 13.8L16.5 20L34 5" pathLength={1} fill="none" stroke="#fff" strokeWidth={3.6} strokeLinejoin="round" className="logo-line" /></svg>;
export const Wordmark = () => <span className="group/logo inline-flex items-center gap-3 text-[19px] font-semibold tracking-[-0.03em] whitespace-nowrap [font-stretch:125%]"><Mark className="size-7" />{APP}</span>;
