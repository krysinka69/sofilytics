import { describe, expect, it } from "vitest";
import { Decimal, parseDecimal, toMinor, toOddsInt } from "@/lib/engine/money";
import { combinations, settle, type BetInput, type LegStatus, type Status } from "@/lib/engine/settle";
import { bucketLabel, computeMetrics, DEFAULT_ODDS_BUCKETS, inBucket, runningBalance, type MetricBet } from "@/lib/engine/metrics";
import * as calc from "@/lib/engine/calculators";
import { dayStart, localParts, zonedToMs } from "@/lib/engine/time";

const bet = (o: Partial<BetInput> & { status: Status }): BetInput =>
  ({ type: "single", side: "back", odds: toOddsInt(2.5), stake: toMinor(100), ...o });
const legs = (...l: [number, LegStatus][]) => l.map(([o, status]) => ({ odds: toOddsInt(o), status }));

describe("money", () => {
  it("rounds half up without binary error", () => {
    expect(toMinor("1.005")).toBe(101);
    expect(toMinor("0.1") + toMinor("0.2")).toBe(toMinor("0.3"));
  });
  it.each([["1 234,50 Kč", 1234.5], ["1,234.50", 1234.5], ["1.234,50", 1234.5], ["2.10", 2.1], ["1,85", 1.85], ["1.234.567", 1234567], ["-5", -5]])(
    "reads %s", (t, v) => expect(parseDecimal(t)?.toNumber()).toBe(v));
  it.each(["", "abc", "1.2x", "1e5", "--3"])("rejects %j", (t) => expect(parseDecimal(t)).toBeNull());
});

describe("single settlement", () => {
  it.each<[Status, number | null, number | null]>([
    ["pending", null, null], ["won", 25000, 15000], ["lost", 0, -10000], ["void", 10000, 0],
    ["half_won", 17500, 7500], ["half_lost", 5000, -5000],
  ])("%s", (status, payout, profit) => expect(settle(bet({ status }))).toMatchObject({ payout, profit, risk: 10000, potentialPayout: 25000 }));
  it("cash-out uses the amount received", () => {
    expect(settle(bet({ status: "cashed_out", cashout: 6000 })).profit).toBe(-4000);
    expect(settle(bet({ status: "cashed_out", cashout: 14000 })).profit).toBe(4000);
  });
  it("a reported payout wins over the calculated one, but not while pending", () => {
    expect(settle(bet({ status: "won", payoutOverride: 25003 })).profit).toBe(15003);
    expect(settle(bet({ status: "pending", payoutOverride: 25003 })).profit).toBeNull();
  });
  it("adds a bonus only to a win", () => {
    expect(settle(bet({ status: "won", bonus: 500 })).profit).toBe(15500);
    expect(settle(bet({ status: "lost", bonus: 500 })).profit).toBe(-10000);
  });
});

describe("free bets", () => {
  it.each<[Status, number]>([["won", 15000], ["lost", 0], ["void", 0], ["half_won", 7500], ["half_lost", 0]])(
    "%s risks nothing", (status, profit) => expect(settle(bet({ status, freebet: true }))).toMatchObject({ risk: 0, profit }));
});

describe("lay bets", () => {
  const lay = (status: Status, extra = {}) => settle(bet({ side: "lay", odds: toOddsInt(3), status, ...extra }));
  it("risks the liability", () => expect(lay("pending").risk).toBe(20000));
  it("wins the backer's stake, loses the liability", () => {
    expect(lay("won").profit).toBe(10000);
    expect(lay("lost").profit).toBe(-20000);
    expect(lay("void").profit).toBe(0);
    expect(lay("half_won").profit).toBe(5000);
    expect(lay("half_lost").profit).toBe(-10000);
  });
  it("takes commission from winnings only", () => {
    expect(lay("won", { commission: "5" }).profit).toBe(9500);
    expect(lay("lost", { commission: "5" }).profit).toBe(-20000);
  });
});

describe("accumulators", () => {
  const acca = (l: [number, LegStatus][], extra: Partial<BetInput> = {}) =>
    settle(bet({ type: "accumulator", status: "pending", odds: toOddsInt(6), legs: legs(...l), ...extra }));
  it("wins when every selection wins", () => expect(acca([[2, "won"], [3, "won"]])).toMatchObject({ status: "won", profit: 50000 }));
  it("loses on one loss, even with others open", () => expect(acca([[2, "pending"], [3, "lost"]])).toMatchObject({ status: "lost", profit: -10000 }));
  it("stays pending otherwise", () => expect(acca([[2, "won"], [3, "pending"]])).toMatchObject({ status: "pending", profit: null }));
  it("drops a void selection from the odds", () => expect(acca([[2, "won"], [3, "void"]]).payout).toBe(20000));
  it("handles half results", () => {
    expect(acca([[2, "won"], [3, "half_won"]]).payout).toBe(40000);
    expect(acca([[2, "won"], [3, "half_lost"]]).payout).toBe(10000);
  });
  it("returns the stake when all are void", () => expect(acca([[2, "void"], [3, "void"]])).toMatchObject({ status: "void", profit: 0 }));
  it("keeps an odds boost", () => expect(acca([[2, "won"], [3, "won"]], { odds: toOddsInt(7.8) }).payout).toBe(78000));
  it("keeps a known result when selections were never marked", () =>
    expect(acca([[2, "pending"], [3, "pending"]], { status: "lost" })).toMatchObject({ status: "lost", profit: -10000 }));
});

describe("system bets", () => {
  const sys = (l: [number, LegStatus][], sizes: number[], stake = 300) =>
    settle(bet({ type: "system", status: "pending", stake: toMinor(stake), systemSizes: sizes, legs: legs(...l) }));
  it("2/3 with one loss pays one line", () => expect(sys([[2, "won"], [2, "won"], [2, "lost"]], [2])).toMatchObject({ status: "won", payout: 40000, profit: 10000 }));
  it("2/3 all won pays three lines", () => expect(sys([[2, "won"], [3, "won"], [4, "won"]], [2]).payout).toBe((6 + 8 + 12) * 10000));
  it("loses with too few winners", () => expect(sys([[2, "won"], [2, "lost"], [2, "lost"]], [2])).toMatchObject({ status: "lost", profit: -30000 }));
  it("a trixie is 2s and 3s over four lines", () => expect(sys([[2, "won"], [2, "won"], [2, "won"]], [2, 3], 400).payout).toBe(200000));
  it("waits for every selection", () => expect(sys([[2, "won"], [2, "won"], [2, "pending"]], [2]).profit).toBeNull());
  it("counts combinations", () => expect(combinations(10, 3)).toBe(120));
});

describe("CLV and EV", () => {
  it("is positive when the price taken beat the close", () => {
    expect(settle(bet({ status: "won", odds: toOddsInt(2.1), closingOdds: toOddsInt(2) })).clv).toBe(50000);
    expect(settle(bet({ status: "won", odds: toOddsInt(1.9), closingOdds: toOddsInt(2) })).clv).toBe(-50000);
  });
  it("reverses for lay bets", () => expect(settle(bet({ side: "lay", status: "won", odds: toOddsInt(2), closingOdds: toOddsInt(2.1) })).clv).toBe(50000));
  it("EV", () => {
    expect(settle(bet({ status: "pending", odds: toOddsInt(2.1), probability: "50" })).ev).toBe(50000);
    expect(settle(bet({ side: "lay", status: "pending", odds: toOddsInt(2), probability: "50" })).ev).toBe(0);
  });
});

const row = (o: Partial<MetricBet> & { profit: number | null }): MetricBet => ({
  placedAt: 0, status: o.profit === null ? "pending" : o.profit > 0 ? "won" : o.profit < 0 ? "lost" : "void", freebet: false,
  odds: 20000, stake: 100, risk: 100, payout: o.profit === null ? null : 100 + o.profit, potentialPayout: 200, clv: null, ev: null, ...o });

describe("metrics", () => {
  it("never counts pending bets as profit or turnover", () => {
    const m = computeMetrics([row({ profit: 100 }), row({ profit: null })]);
    expect(m).toMatchObject({ bets: 2, settled: 1, pending: 1, turnover: 100, netProfit: 100, yield: 100, pendingStake: 100, pendingReturns: 200, pendingProfit: 100 });
  });
  it("win rate ignores voids; streaks survive them", () => {
    const m = computeMetrics([100, 0, 100, -100, -100, -100, 100].map((profit) => row({ profit })));
    expect(m.winRate).toBe(50);
    expect(m).toMatchObject({ longestWin: 2, longestLoss: 3, pushes: 1, maxDrawdown: 300, netProfit: 0, profitFactor: 1 });
  });
  it("drawdown counts a losing start", () => expect(computeMetrics([row({ profit: -100 }), row({ profit: 50 })]).maxDrawdown).toBe(100));
  it("weights CLV by stake", () => {
    const m = computeMetrics([row({ profit: 1, clv: 100000, stake: 300 }), row({ profit: 1, clv: -20000, stake: 100 })]);
    expect(m.avgClv).toBe(4); expect(m.weightedClv).toBe(7); expect(m.beatClosing).toBe(50);
  });
  it("a lost free bet is a loss that costs nothing", () => {
    const m = computeMetrics([row({ profit: 0, status: "lost", risk: 0, payout: 0, freebet: true })]);
    expect(m).toMatchObject({ losses: 1, netProfit: 0, turnover: 0, yield: null });
  });
  it("medians and empties", () => {
    expect(computeMetrics([row({ profit: 1, stake: 100 }), row({ profit: 1, stake: 300 })]).medianStake).toBe(200);
    expect(computeMetrics([])).toMatchObject({ bets: 0, yield: null, winRate: null, avgOdds: null });
  });
  it("odds buckets do not overlap", () => {
    for (const o of [10000, 14999, 15000, 19950, 49999, 50000, 990000])
      expect(DEFAULT_ODDS_BUCKETS.filter((b) => inBucket(o, b))).toHaveLength(1);
    expect(DEFAULT_ODDS_BUCKETS.map(bucketLabel)[0]).toBe("1.00–1.49");
  });
  it("running balance keeps deposits apart from order of entry", () =>
    expect(runningBalance(1000, [{ at: 2, amount: -100 }, { at: 1, amount: 500 }]).map((p) => p.balance)).toEqual([1500, 1400]));
});

describe("odds formats", () => {
  const n = (d: Decimal | null) => d!.toNumber();
  it("converts both ways", () => {
    expect(n(calc.decimalToAmerican(new Decimal(2.5)))).toBe(150); expect(n(calc.decimalToAmerican(new Decimal(1.5)))).toBe(-200);
    expect(n(calc.americanToDecimal(new Decimal(-200)))).toBe(1.5); expect(calc.decimalToFraction(new Decimal(2.5))).toBe("3/2");
    expect(n(calc.fractionToDecimal("11/8"))).toBe(2.375); expect(calc.fractionToDecimal("1/0")).toBeNull();
  });
});

describe("hedging", () => {
  const n = (d: Decimal) => d.toNumber(), bet = { stake: 100, odds: 3, hedgeOdds: 2, mode: "back" } as const;
  it("backing the other side evens out both results", () => {
    const { equal } = calc.hedge(bet); expect([equal.hedgeStake, equal.ifFirstWins, equal.ifHedgeWins].map(n)).toEqual([150, 50, 50]);
  });
  it("laying counts liability and commission", () => {
    const i = { ...bet, hedgeOdds: 2.5, mode: "lay", commissionPct: 5 } as const, { equal } = calc.hedge(i);
    expect(equal.ifFirstWins.minus(equal.ifHedgeWins).abs().toNumber()).toBeLessThanOrEqual(0.03);
    expect(n(equal.liability)).toBeCloseTo(n(equal.hedgeStake) * 1.5, 2);
  });
  it("a free bet has no stake to lose or get back", () => {
    const { equal, cover } = calc.hedge({ ...bet, freebet: true }); expect([equal.hedgeStake, equal.ifFirstWins, equal.ifHedgeWins, cover].map(n)).toEqual([100, 100, 100, 0]);
  });
  it("covering the stake leaves the rest on the original", () => {
    const { cover, most } = calc.hedge(bet); expect(n(cover)).toBe(100);
    expect([calc.hedgeAt(bet, cover).ifHedgeWins, calc.hedgeAt(bet, cover).ifFirstWins, calc.hedgeAt(bet, most).ifFirstWins].map(n)).toEqual([0, 100, 0]);
  });
  it("shows a certain loss when the prices are bad", () => expect(n(calc.hedge({ ...bet, odds: 1.8, hedgeOdds: 1.8 }).equal.ifFirstWins)).toBeLessThan(0));
});

describe("time", () => {
  const tz = "Europe/Prague";
  it("follows daylight saving", () => {
    expect(new Date(zonedToMs(2026, 7, 1, 12, 0, tz)).toISOString()).toBe("2026-07-01T10:00:00.000Z");
    expect(new Date(zonedToMs(2026, 12, 1, 12, 0, tz)).toISOString()).toBe("2026-12-01T11:00:00.000Z");
    expect(dayStart("2026-03-30", tz) - dayStart("2026-03-29", tz)).toBe(23 * 3600_000);
    expect(dayStart("2026-10-26", tz) - dayStart("2026-10-25", tz)).toBe(25 * 3600_000);
  });
  it("uses the local day and a Monday week", () => {
    expect(localParts(Date.parse("2026-12-20T23:30:00Z"), tz)).toEqual({ date: "2026-12-21", month: "2026-12", week: "2026-12-21", hour: 0, weekday: 0 });
  });
});
