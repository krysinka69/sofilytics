/**
 * Every statistic the app shows, from settled bet rows. Definitions:
 *
 *   turnover     money put at risk on settled bets (free bets add 0, lay bets add their liability)
 *   net profit   payouts - turnover, settled bets only
 *   yield (ROI)  net profit / turnover. The two names mean the same number, so it is shown once.
 *   win rate     wins / (wins + losses); voids and break-even cash-outs are in neither
 *   profit factor  sum of winning profits / sum of losing amounts
 *   drawdown     largest fall of cumulative profit from an earlier peak (the start counts as a peak of 0)
 */
import { Decimal, fromMinor, roundMinor } from "./money";
import type { Status } from "./settle";

export interface MetricBet {
  placedAt: number;
  status: Status;
  freebet: boolean;
  odds: number;
  /** in the reporting currency, minor units */
  stake: number;
  risk: number;
  payout: number | null;
  profit: number | null;
  potentialPayout: number;
  clv: number | null;
  ev: number | null;
}
export type Outcome = "win" | "loss" | "push" | "pending";

export function outcome(b: Pick<MetricBet, "status" | "profit">): Outcome {
  if (b.status === "pending" || b.profit === null) return "pending";
  if (b.status === "void") return "push";
  if (b.status === "lost" || b.status === "half_lost") return "loss";
  if (b.profit > 0) return "win";
  return b.profit < 0 ? "loss" : "push";
}

export interface Metrics {
  bets: number; settled: number; pending: number;
  wins: number; losses: number; pushes: number;
  turnover: number; grossReturns: number; grossWinnings: number; grossLosses: number; netProfit: number;
  yield: number | null; winRate: number | null; profitFactor: number | null;
  avgOdds: number | null; avgStake: number | null; medianStake: number | null;
  maxDrawdown: number; longestWin: number; longestLoss: number;
  clvBets: number; avgClv: number | null; weightedClv: number | null; beatClosing: number | null;
  evBets: number; avgEv: number | null;
  pendingStake: number; pendingReturns: number; pendingProfit: number;
}

const ratio = (a: number, b: number) => (b === 0 ? null : new Decimal(a).div(b).toNumber());
export const pct = (a: number, b: number) => (b === 0 ? null : new Decimal(a).div(b).times(100).toNumber());

/** `bets` must be in placement order: drawdown and streaks depend on it. */
export function computeMetrics(bets: MetricBet[]): Metrics {
  let settled = 0, wins = 0, losses = 0, pushes = 0, turnover = 0, returns = 0, won = 0, lost = 0;
  let oddsSum = 0, stakeSum = 0, clvSum = 0, clvBets = 0, clvStake = 0, beat = 0, evSum = 0, evBets = 0;
  let clvWeighted = new Decimal(0);
  let pending = 0, pendingStake = 0, pendingReturns = 0;
  let cumulative = 0, peak = 0, maxDrawdown = 0, winRun = 0, lossRun = 0, longestWin = 0, longestLoss = 0;
  const stakes: number[] = [];
  for (const b of bets) {
    oddsSum += b.odds; stakeSum += b.stake; stakes.push(b.stake);
    if (b.clv !== null) {
      clvBets++; clvSum += b.clv; clvStake += b.stake;
      clvWeighted = clvWeighted.plus(new Decimal(b.clv).times(b.stake));
      if (b.clv > 0) beat++;
    }
    if (b.ev !== null) { evBets++; evSum += b.ev; }
    const o = outcome(b);
    if (o === "pending") { pending++; pendingStake += b.risk; pendingReturns += b.potentialPayout; continue; }
    settled++; turnover += b.risk; returns += b.payout!;
    if (b.profit! > 0) won += b.profit!; else lost -= b.profit!;
    cumulative += b.profit!;
    peak = Math.max(peak, cumulative);
    maxDrawdown = Math.max(maxDrawdown, peak - cumulative);
    if (o === "win") { wins++; winRun++; lossRun = 0; longestWin = Math.max(longestWin, winRun); }
    else if (o === "loss") { losses++; lossRun++; winRun = 0; longestLoss = Math.max(longestLoss, lossRun); }
    else pushes++;
  }
  stakes.sort((a, b) => a - b);
  const mid = stakes.length >> 1;
  const n = bets.length;
  return {
    bets: n, settled, pending, wins, losses, pushes,
    turnover, grossReturns: returns, grossWinnings: won, grossLosses: lost, netProfit: won - lost,
    yield: pct(won - lost, turnover), winRate: pct(wins, wins + losses), profitFactor: ratio(won, lost),
    avgOdds: n ? oddsSum / n / 10_000 : null,
    avgStake: n ? roundMinor(new Decimal(stakeSum).div(n)) : null,
    medianStake: n ? (n % 2 ? stakes[mid] : roundMinor(new Decimal(stakes[mid - 1] + stakes[mid]).div(2))) : null,
    maxDrawdown, longestWin, longestLoss,
    clvBets, avgClv: clvBets ? clvSum / clvBets / 10_000 : null,
    weightedClv: clvStake ? clvWeighted.div(clvStake).div(10_000).toNumber() : null,
    beatClosing: pct(beat, clvBets),
    evBets, avgEv: evBets ? evSum / evBets / 10_000 : null,
    pendingStake, pendingReturns, pendingProfit: pendingReturns - pendingStake,
  };
}

export interface OddsBucket { from: number; to: number | null }
export const DEFAULT_ODDS_BUCKETS: OddsBucket[] = [
  { from: 1, to: 1.5 }, { from: 1.5, to: 2 }, { from: 2, to: 2.5 }, { from: 2.5, to: 3 },
  { from: 3, to: 5 }, { from: 5, to: 10 }, { from: 10, to: null },
];
/** Buckets include their lower edge and exclude their upper one, so 1.4999 and 1.50 never share a row. */
export function bucketLabel(b: OddsBucket): string {
  return b.to === null ? `${b.from.toFixed(2)}+` : `${b.from.toFixed(2)}–${(b.to - 0.01).toFixed(2)}`;
}
export function inBucket(odds: number, b: OddsBucket): boolean {
  return odds >= Math.round(b.from * 10_000) && (b.to === null || odds < Math.round(b.to * 10_000));
}

export interface LedgerEntry { at: number; amount: number }
/** Balance after every entry. Bets add their profit; deposits, withdrawals and transfers add their amount. */
export function runningBalance(initial: number, entries: LedgerEntry[]): { at: number; balance: number }[] {
  let balance = initial;
  return [...entries].sort((a, b) => a.at - b.at).map((e) => ({ at: e.at, balance: (balance += e.amount) }));
}
export const minorToNumber = (minor: number) => fromMinor(minor).toNumber();
