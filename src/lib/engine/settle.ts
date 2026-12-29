/**
 * Settles one bet. This is the only place that decides what a bet paid.
 *
 *   risk    what the bettor stood to lose: the stake, 0 for a free bet, the liability for a lay bet
 *   payout  what came back, including the returned risk
 *   profit  payout - risk (never set while a bet is pending)
 */
import { Decimal, fromOddsInt, roundMinor, toOddsInt } from "./money";

export const STATUSES = ["pending", "won", "lost", "void", "half_won", "half_lost", "cashed_out"] as const;
export type Status = (typeof STATUSES)[number];
export const LEG_STATUSES = ["pending", "won", "lost", "void", "half_won", "half_lost"] as const;
export type LegStatus = (typeof LEG_STATUSES)[number];
export const BET_TYPES = ["single", "accumulator", "system"] as const;
export type BetType = (typeof BET_TYPES)[number];
export type Side = "back" | "lay";

export interface LegInput { odds: number; status: LegStatus }
export interface BetInput {
  type: BetType;
  side: Side;
  status: Status;
  /** odds x 10 000 */
  odds: number;
  /** minor units; for a lay bet this is the backer's stake */
  stake: number;
  freebet?: boolean;
  /** percent taken from net winnings, e.g. "2.5" */
  commission?: string | null;
  /** money the bookmaker added to a winning ticket, minor units */
  bonus?: number | null;
  /** minor units, required when status is cashed_out */
  cashout?: number | null;
  /** the payout the bookmaker actually reported; wins over the calculated one */
  payoutOverride?: number | null;
  /** system bets: how many selections each combination has, e.g. [2, 3] */
  systemSizes?: number[] | null;
  legs?: LegInput[];
  closingOdds?: number | null;
  /** the bettor's own probability that the selection wins, percent */
  probability?: string | null;
}
export interface BetResult {
  status: Status;
  risk: number;
  potentialPayout: number;
  payout: number | null;
  profit: number | null;
  /** percent x 10 000; null without closing odds */
  clv: number | null;
  /** percent x 10 000; null without an estimated probability */
  ev: number | null;
}

/** What one settled selection multiplies the running stake by. */
export function legFactor(odds: Decimal, status: LegStatus): Decimal | null {
  switch (status) {
    case "won": return odds;
    case "lost": return new Decimal(0);
    case "void": return new Decimal(1);
    case "half_won": return odds.plus(1).div(2);
    case "half_lost": return new Decimal(0.5);
    case "pending": return null;
  }
}

/** Sum over every combination of `size` factors of their product (elementary symmetric polynomial). */
export function sumOfCombinations(factors: Decimal[], size: number): Decimal {
  const e = Array.from({ length: size + 1 }, (_, i) => new Decimal(i === 0 ? 1 : 0));
  for (const f of factors) for (let k = size; k >= 1; k--) e[k] = e[k].plus(e[k - 1].times(f));
  return e[size];
}
export function combinations(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/** The return multiple of a system stake, where the total stake is split evenly over all combinations. */
export function systemMultiple(factors: Decimal[], sizes: number[]): Decimal {
  const lines = sizes.reduce((n, k) => n + combinations(factors.length, k), 0);
  if (!lines) return new Decimal(0);
  return sizes.reduce((sum, k) => sum.plus(sumOfCombinations(factors, k)), new Decimal(0)).div(lines);
}

/** An accumulator's status from its selections; null while it cannot be decided. */
export function accumulatorStatus(legs: LegInput[]): Status | null {
  if (!legs.length) return null;
  if (legs.some((l) => l.status === "lost")) return "lost";
  if (legs.some((l) => l.status === "pending")) return "pending";
  if (legs.every((l) => l.status === "void")) return "void";
  return "won";
}

/** Combined odds of the selections as an odds integer, before anything is settled. */
export function combinedOdds(type: BetType, legs: LegInput[], sizes?: number[] | null): number {
  const odds = legs.map((l) => fromOddsInt(l.odds));
  if (type === "system") return toOddsInt(systemMultiple(odds, sizes ?? []));
  return toOddsInt(odds.reduce((a, b) => a.times(b), new Decimal(1)));
}

export function clvPercent(side: Side, odds: number, closing: number): number {
  const ratio = side === "back" ? new Decimal(odds).div(closing) : new Decimal(closing).div(odds);
  return roundMinor(ratio.minus(1).times(100).times(10_000));
}

export function evPercent(side: Side, odds: number, probability: Decimal.Value): number {
  const p = new Decimal(probability).div(100), o = fromOddsInt(odds);
  const ev = side === "back"
    ? p.times(o).minus(1)
    : new Decimal(1).minus(p).div(o.minus(1)).minus(p); // per unit of liability
  return roundMinor(ev.times(100).times(10_000));
}

export function settle(bet: BetInput): BetResult {
  const odds = fromOddsInt(bet.odds);
  const stake = new Decimal(bet.stake);
  const free = !!bet.freebet && bet.side === "back";
  const lay = bet.side === "lay";
  const risk = free ? new Decimal(0) : lay ? stake.times(odds.minus(1)) : stake;
  const legs = bet.legs ?? [];
  const keepRate = new Decimal(1).minus(new Decimal(bet.commission || 0).div(100));

  /** From a back-style return multiple to money back, for a stake that is or is not returned. */
  const returned = (multiple: Decimal, status: Status): Decimal => {
    let gross: Decimal;
    if (lay) {
      // won = the selection lost, so the layer keeps the backer's stake
      gross = status === "won" ? risk.plus(stake)
        : status === "half_won" ? risk.plus(stake.div(2))
        : status === "half_lost" ? risk.div(2)
        : status === "void" ? risk : new Decimal(0);
    } else if (free) {
      gross = Decimal.max(0, stake.times(multiple.minus(1)));
    } else {
      gross = stake.times(multiple);
    }
    const win = gross.minus(risk);
    return win.gt(0) ? risk.plus(win.times(keepRate)) : gross;
  };

  // The status can follow from the selections, unless the ticket was cashed out or voided as a whole.
  let status = bet.status;
  let multiple: Decimal | null = null;
  if (bet.type === "system" && legs.length && status !== "cashed_out" && status !== "void") {
    const factors = legs.map((l) => legFactor(fromOddsInt(l.odds), l.status));
    if (factors.every((f) => f !== null)) {
      multiple = systemMultiple(factors as Decimal[], bet.systemSizes ?? []);
      status = legs.every((l) => l.status === "void") ? "void" : multiple.isZero() ? "lost" : "won";
    } else if (status === "won" && bet.payoutOverride == null) {
      status = "pending"; // a system's return is unknown until every selection is settled
    }
  }
  if (bet.type === "accumulator" && legs.length && status !== "cashed_out" && status !== "void") {
    const fromLegs = accumulatorStatus(legs);
    // A ticket can be known lost or won while the source left some selections unmarked.
    if (status === "pending" && fromLegs) status = fromLegs;
    else if (fromLegs && fromLegs !== "pending") status = fromLegs;
    if (status === "won" && legs.every((l) => l.status !== "pending")) {
      // Keep any odds boost: scale the ticket's own odds by how each selection finished.
      multiple = legs.reduce((m, l) => {
        const o = fromOddsInt(l.odds);
        return l.status === "won" ? m : m.times(legFactor(o, l.status)!).div(o);
      }, odds);
    }
  }
  if (multiple === null) {
    multiple = status === "won" ? odds
      : status === "half_won" ? odds.plus(1).div(2)
      : status === "half_lost" ? new Decimal(0.5)
      : status === "void" ? new Decimal(1) : new Decimal(0);
  }

  const bonus = bet.bonus ?? 0;
  const riskMinor = roundMinor(risk);
  const potentialPayout = roundMinor(returned(odds, "won")) + bonus;
  let payout: number | null = null;
  if (status !== "pending") {
    if (bet.payoutOverride != null) payout = bet.payoutOverride;
    else if (status === "cashed_out") payout = bet.cashout ?? 0;
    // A free bet that is only half lost or voided returns no money of the bettor's.
    else if (free && (status === "half_lost" || status === "void" || status === "lost")) payout = 0;
    else payout = roundMinor(returned(multiple, status)) + (status === "won" || status === "half_won" ? bonus : 0);
  }
  return {
    status, risk: riskMinor, potentialPayout, payout,
    profit: payout === null ? null : payout - riskMinor,
    clv: bet.closingOdds ? clvPercent(bet.side, bet.odds, bet.closingOdds) : null,
    ev: bet.probability ? evPercent(bet.side, bet.odds, bet.probability) : null,
  };
}
