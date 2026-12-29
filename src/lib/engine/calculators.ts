import { Decimal } from "./money";

type D = Decimal;
const D = (v: Decimal.Value) => new Decimal(v);
const round2 = (d: D) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

export function decimalToAmerican(odds: D): D | null {
  if (odds.lte(1)) return null;
  return odds.gte(2) ? odds.minus(1).times(100) : D(-100).div(odds.minus(1));
}
export function americanToDecimal(a: D): D | null {
  if (a.abs().lt(100)) return null;
  return a.gt(0) ? a.div(100).plus(1) : D(100).div(a.abs()).plus(1);
}
/** Closest fraction with a denominator up to 100, by continued fractions. */
export function decimalToFraction(odds: D): string | null {
  if (odds.lte(1)) return null;
  const [n, d] = odds.minus(1).toFraction(100);
  return `${n}/${d}`;
}
export function fractionToDecimal(text: string): D | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[/:]\s*(\d+(?:\.\d+)?)\s*$/.exec(text);
  return m && Number(m[2]) > 0 && Number(m[1]) > 0 ? D(m[1]).div(m[2]).plus(1) : null;
}

export interface HedgeInput {
  stake: Decimal.Value; odds: Decimal.Value; hedgeOdds: Decimal.Value;
  /** back: bet on the other side. lay: lay the same selection on an exchange. */
  mode: "back" | "lay";
  commissionPct?: Decimal.Value;
  /** The original stake was a free bet: nothing is lost with it, and it is not paid back. */
  freebet?: boolean;
}
const parts = (i: HedgeInput) => {
  const s = D(i.stake), h = D(i.hedgeOdds), keep = D(1).minus(D(i.commissionPct ?? 0).div(100));
  // For each unit staked on the hedge: what it costs if the original wins, and what it earns if the hedge wins.
  return { win: s.times(D(i.odds).minus(1)), loss: i.freebet ? D(0) : s, cost: i.mode === "back" ? D(1) : h.minus(1), gain: i.mode === "back" ? h.minus(1).times(keep) : keep };
};
/** Both results of an open bet once `hedgeStake` is put on the hedge. */
export function hedgeAt(i: HedgeInput, hedgeStake: Decimal.Value) {
  const { win, loss, cost, gain } = parts(i), x = D(hedgeStake);
  return { hedgeStake: x, liability: round2(x.times(cost)), ifFirstWins: round2(win.minus(x.times(cost))), ifHedgeWins: round2(x.times(gain).minus(loss)) };
}
/** The hedge stakes worth knowing: the same result either way, losing nothing if the original loses, and losing nothing if it wins. */
export function hedge(i: HedgeInput) {
  const { win, loss, cost, gain } = parts(i);
  return { equal: hedgeAt(i, round2(win.plus(loss).div(cost.plus(gain)))), cover: round2(loss.div(gain)), most: round2(win.div(cost)) };
}

/** Small seeded generator so a simulation can be repeated exactly. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
