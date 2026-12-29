"use client";
import { useMemo } from "react";
import { Decimal, fromOddsInt } from "@/lib/engine/money";
import { decimalToAmerican, decimalToFraction } from "@/lib/engine/calculators";
import { tzOffset } from "@/lib/engine/time";
import type { Settings } from "@/lib/settings";
import { useOptions } from "./api";

const MINUS = "\u2212";
const nf = (digits: number) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const n0 = nf(0), n1 = nf(1), n2 = nf(2);
const sign = (v: number, signed: boolean) => (v < 0 ? MINUS : signed && v > 0 ? "+" : "");
/** Whole units, halves rounded away from zero so that gains and losses round alike. */
const units = (minor: number) => Math.sign(minor) * Math.round(Math.abs(minor) / 100);
export const count = (n: number) => n0.format(n);
export function percent(v: number | null | undefined, signed = false, digits = 1) {
  if (v === null || v === undefined) return "–";
  const r = Number(v.toFixed(digits));
  return `${sign(r, signed)}${(digits === 1 ? n1 : n2).format(Math.abs(r))}%`;
}
export const plain = (v: number | null | undefined) => (v === null || v === undefined ? "–" : n2.format(v));
export const tone = (v: number | null | undefined) => (!v ? "text-ink" : v > 0 ? "text-pos" : "text-neg");
export const compact = (minor: number) => {
  const v = minor / 100, a = Math.abs(v);
  return `${v < 0 ? MINUS : ""}${a >= 1e6 ? n1.format(a / 1e6) + "M" : a >= 10_000 ? n1.format(a / 1e3).replace(/\.0$/, "") + "k" : n0.format(a)}`;
};
/** How people write it: 1,240 Kč, not 1,240 CZK. */
export const unit = (currency: string) => ({ CZK: "Kč", EUR: "€", USD: "$", GBP: "£", PLN: "zł", HUF: "Ft" } as Record<string, string>)[currency] ?? currency;
export const STATUS_LABEL = { pending: "Pending", won: "Won", lost: "Lost", void: "Void", half_won: "Half won", half_lost: "Half lost", cashed_out: "Cashed out" } as const;
export const TYPE_LABEL = { single: "Single", accumulator: "Accumulator", system: "System" } as const;

export function formatters(s: Pick<Settings, "currency" | "timezone" | "dateFormat" | "oddsFormat">) {
  const day = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return s.dateFormat === "yyyy-mm-dd" ? iso : s.dateFormat === "dd/mm/yyyy" ? `${d}/${m}/${y}` : s.dateFormat === "mm/dd/yyyy" ? `${m}/${d}/${y}` : `${+d}. ${+m}. ${y}`;
  };
  const wall = (ms: number) => new Date(ms + tzOffset(ms, s.timezone)).toISOString();
  return {
    currency: s.currency, unit: unit(s.currency), day,
    /** exact amount */
    money: (minor: number | null | undefined, signed = false, currency: string = s.currency) => minor === null || minor === undefined ? "–" : `${sign(minor, signed)}${n2.format(Math.abs(minor) / 100)} ${unit(currency)}`,
    /** rounded to whole units, for headline figures */
    whole: (minor: number | null | undefined, signed = false, currency: string = s.currency) => minor === null || minor === undefined ? "–" : `${sign(units(minor), signed)}${n0.format(Math.abs(units(minor)))} ${unit(currency)}`,
    /** the same without its currency */
    round: (minor: number | null | undefined, signed = false) => minor === null || minor === undefined ? "–" : `${sign(units(minor), signed)}${n0.format(Math.abs(units(minor)))}`,
    amount: (minor: number | null | undefined, signed = false) => minor === null || minor === undefined ? "–" : `${sign(minor, signed)}${n2.format(Math.abs(minor) / 100)}`,
    dateTime: (ms: number) => { const w = wall(ms); return `${day(w.slice(0, 10))} ${w.slice(11, 16)}`; },
    date: (ms: number) => day(wall(ms).slice(0, 10)),
    /** value for a datetime-local input, in the user's timezone */
    input: (ms: number) => wall(ms).slice(0, 16),
    odds: (int: number | null | undefined) => {
      if (int === null || int === undefined) return "–";
      const o = fromOddsInt(int);
      if (s.oddsFormat === "fractional") return decimalToFraction(o) ?? "evens";
      if (s.oddsFormat === "american") { const a = decimalToAmerican(o); return a ? `${a.gt(0) ? "+" : MINUS}${a.abs().toFixed(0)}` : "–"; }
      const text = o.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toString(), decimals = text.split(".")[1]?.length ?? 0;
      return decimals < 2 ? o.toFixed(2) : text;
    },
  };
}
export type Format = ReturnType<typeof formatters>;
const FALLBACK = { currency: "CZK", timezone: "Europe/Prague", dateFormat: "d.m.yyyy", oddsFormat: "decimal" } as const;
export function useFormat(): Format {
  const s = useOptions()?.settings;
  return useMemo(() => formatters(s ?? FALLBACK), [s]);
}
