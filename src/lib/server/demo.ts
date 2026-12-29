import "server-only";
import { get, run, transaction } from "./db";
import { bookmakerId, describeLegs, saveBet, type BetDraft } from "./bets";
import { UserError } from "./auth";
import { mulberry32 } from "../engine/calculators";
import { toMinor, toOddsInt } from "../engine/money";
import { combinedOdds, type LegStatus, type Status } from "../engine/settle";

const FIXTURES: [string, string, string, string[], string[]][] = [
  ["Football", "England", "Premier League", ["Arsenal", "Everton", "Brighton", "Fulham", "Aston Villa", "Brentford"], ["Asian Handicap", "Total Goals", "Match Winner (1X2)"]],
  ["Football", "Czechia", "Chance Liga", ["Sparta Praha", "Slavia Praha", "Viktoria Plzeň", "Baník Ostrava", "Slovan Liberec"], ["Match Winner (1X2)", "Total Goals", "Draw No Bet"]],
  ["Ice hockey", "Czechia", "Tipsport extraliga", ["Pardubice", "Třinec", "Kometa Brno", "Litvínov", "Mladá Boleslav"], ["Match Winner", "Handicap", "Total Goals"]],
  ["Tennis", "", "ATP Tour", ["J. Lehečka", "T. Macháč", "J. Menšík", "C. Ruud", "A. de Minaur"], ["Match Winner", "Total Match Games"]],
  ["Basketball", "Europe", "EuroLeague", ["Žalgiris", "Olympiakos", "Baskonia", "Partizan", "Virtus Bologna"], ["Handicap", "Total Game Points"]],
];

/** Generated tickets with one consistent story: a small edge on football, a losing habit on accumulators. */
export function loadDemo(userId: number) {
  if (get("SELECT 1 FROM bankrolls WHERE user_id = ? AND is_demo = 1", userId)) throw new UserError("Demo data is already loaded.");
  const rand = mulberry32(20_26), pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  const now = Date.now(), DAY = 86_400_000, start = now - 210 * DAY;
  return transaction(() => {
    const roll = (name: string, initial: number, currency = "CZK") => Number(run("INSERT INTO bankrolls (user_id, name, currency, initial_balance, opened_at, is_demo) VALUES (?,?,?,?,?,1)", userId, name, currency, toMinor(initial), start - DAY).lastInsertRowid);
    const main = roll("Demo – Main", 40_000), exchange = roll("Demo – Accumulators", 10_000);
    const tx = (b: number, kind: string, amount: number, day: number, note: string, group: string | null = null) =>
      run("INSERT INTO transactions (user_id, bankroll_id, kind, amount, at, note, transfer_group) VALUES (?,?,?,?,?,?,?)", userId, b, kind, toMinor(amount), start + day * DAY, note, group);
    tx(main, "deposit", 15_000, 45, "Demo top-up"); tx(main, "withdrawal", -8_000, 150, "Demo payout");
    tx(main, "transfer", -5_000, 100, "Demo transfer", "demo"); tx(exchange, "transfer", 5_000, 100, "Demo transfer", "demo");
    const books = ["Betano", "Fortuna", "Tipsport", "Chance", "Pinnacle"].map((n) => bookmakerId(userId, n)!);

    const leg = () => {
      const [sport, country, competition, teams, markets] = pick(FIXTURES);
      const home = pick(teams), away = pick(teams.filter((t) => t !== home)), market = pick(markets);
      const line = pick(["1.5", "2.5", "3.5"]);
      const selection = market.startsWith("Total") ? `${pick(["Over", "Under"])} ${sport === "Basketball" ? "161.5" : sport === "Tennis" ? "22.5" : line}` : /andicap/.test(market) ? `${home} ${pick(["-1.5", "-0.25", "+0.5"])}` : pick([home, away]);
      return { sport, country, competition, event: `${home} - ${away}`, market, selection };
    };
    const base = { bankrollId: main, side: "back" as const, commission: null, bonus: null, cashout: null, payoutOverride: null, systemSizes: null, notes: null, isDemo: true, source: "demo", live: false, freebet: false };
    for (let i = 0; i < 320; i++) {
      const l = leg(), open = i >= 314;
      const placedAt = open ? now - Math.floor(rand() * 20) * 3_600_000 : Math.floor(start + ((i + rand()) / 314) * 208 * DAY);
      const odds = Math.round((rand() < 0.1 ? 3 + rand() * 9 : 1.4 + rand() * 1.3) * 100) / 100;
      const edge = l.sport === "Football" ? 1.05 : l.sport === "Tennis" ? 0.93 : 1.0;
      const chance = Math.min(0.95, (edge * 0.985) / odds), roll = rand();
      let status: Status = open ? "pending" : roll < chance ? "won" : "lost";
      if (!open && l.market === "Asian Handicap" && rand() < 0.15) status = status === "won" ? "half_won" : "half_lost";
      else if (!open && rand() < 0.04) status = "void";
      const stake = pick([200, 300, 300, 500, 500, 800]);
      const cash = status === "lost" && rand() < 0.05;
      const closing = rand() < 0.7 ? Math.max(1.05, (odds / edge) * (0.96 + rand() * 0.08)) : null;
      const b: BetDraft = { ...base, ...l, country: l.country || null, bookmakerId: pick(books), placedAt, type: "single", status: cash ? "cashed_out" : status, cashout: cash ? toMinor(Math.round(stake * (0.3 + rand() * 0.5))) : null,
        odds: toOddsInt(odds), stake: toMinor(stake), live: rand() < 0.25, freebet: rand() < 0.02, closingOdds: closing ? toOddsInt(closing.toFixed(2)) : null, probability: rand() < 0.5 ? ((edge / odds) * 100).toFixed(1) : null,
        tipster: pick([null, null, "Own model", "Forum tip"]), category: pick(["Value", "Value", "Main lines", null]), tags: rand() < 0.15 ? [pick(["Derby", "Late line move"])] : [], legs: [] };
      saveBet(userId, b);
    }
    for (let i = 0; i < 36; i++) {
      const legs = Array.from({ length: 2 + Math.floor(rand() * 3) }, () => {
        const l = leg(), odds = Math.round((1.25 + rand() * 0.7) * 100) / 100, r = rand();
        return { ...l, odds: toOddsInt(odds), status: (r < 0.03 ? "void" : r < 0.9 / odds ? "won" : "lost") as LegStatus };
      });
      const system = i % 9 === 0 && legs.length >= 3;
      saveBet(userId, { ...base, ...describeLegs(legs), market: null, selection: null, bankrollId: exchange, bookmakerId: pick(books), placedAt: Math.floor(start + rand() * 205 * DAY), type: system ? "system" : "accumulator",
        systemSizes: system ? [2] : null, status: "pending", odds: combinedOdds(system ? "system" : "accumulator", legs, [2]), stake: toMinor(pick([100, 150, 200])), closingOdds: null, probability: null, tipster: null, category: "Accumulators", tags: [], legs });
    }
    return { bets: 356 };
  });
}
export function removeDemo(userId: number) {
  return transaction(() => ({ removed: Number(get<{ n: number }>("SELECT count(*) AS n FROM bets WHERE user_id = ? AND bankroll_id IN (SELECT id FROM bankrolls WHERE user_id = ? AND is_demo = 1)", userId, userId)!.n),
    bankrolls: Number(run("DELETE FROM bankrolls WHERE user_id = ? AND is_demo = 1", userId).changes),
    tags: Number(run("DELETE FROM tags WHERE user_id = ? AND id NOT IN (SELECT tag_id FROM bet_tags)", userId).changes) }));
}
