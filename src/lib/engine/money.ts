/**
 * Money and odds as exact integers.
 *
 * Amounts are whole minor units (haléř, cent): 150.25 CZK is 15025.
 * Odds and percentages that must be stored are fixed-point: odds x 10 000.
 * Everything in between is worked out with Decimal and rounded once, half up.
 */
import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };
export const ODDS_SCALE = 10_000;

export function toMinor(value: Decimal.Value): number {
  return new Decimal(value).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}
export function fromMinor(minor: number): Decimal {
  return new Decimal(minor).div(100);
}
export function toOddsInt(value: Decimal.Value): number {
  return new Decimal(value).times(ODDS_SCALE).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}
export function fromOddsInt(int: number): Decimal {
  return new Decimal(int).div(ODDS_SCALE);
}
export function roundMinor(value: Decimal): number {
  return value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Reads a number as people write it: "1 234,50", "1,234.50", "1.234,50 Kč", "2.10".
 * Returns null when the text is not one plain number, so callers can report it.
 */
export function parseDecimal(input: unknown): Decimal | null {
  if (typeof input === "number") return Number.isFinite(input) ? new Decimal(input) : null;
  if (typeof input !== "string") return null;
  let s = input.replace(/[\s\u00a0\u202f']/g, "").replace(/(kč|czk|eur|usd|gbp|pln|[€$£%])/gi, "").replace(/−/g, "-");
  if (!s) return null;
  const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    const [thousands, decimal] = comma > dot ? [".", ","] : [",", "."];
    s = s.split(thousands).join("").replace(decimal, ".");
  } else if (comma >= 0) {
    s = s.indexOf(",") !== comma ? s.split(",").join("") : s.replace(",", ".");
  } else if (dot >= 0 && s.indexOf(".") !== dot) {
    s = s.split(".").join("");
  }
  return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s) ? new Decimal(s) : null;
}
