import { handler } from "@/lib/server/api";
import { all, get } from "@/lib/server/db";
import { bankrollsOf } from "@/lib/server/analytics";
import { usesPrices } from "@/lib/server/bets";

const TEXT = ["sport", "competition", "country", "market", "tipster", "category"] as const;
/** Each market or league with its sport, most used first. `alone` is 0 for one that only occurs next to others in an accumulator: a filter for it would find nothing. */
const bySport = (userId: number, col: "market" | "competition") => all<{ sport: string | null; country: string | null; name: string; alone: number }>(
  `SELECT x.sport, max(x.country) AS country, x.name, max(x.alone) AS alone FROM (SELECT sport, country, ${col} AS name, 1 AS alone FROM bets WHERE user_id = ?1 AND type = 'single'
   UNION ALL SELECT l.sport, l.country, l.${col}, NOT EXISTS (SELECT 1 FROM bet_legs m WHERE m.bet_id = l.bet_id AND (m.${col} IS NOT l.${col} OR m.sport IS NOT l.sport)) FROM bet_legs l JOIN bets b ON b.id = l.bet_id WHERE b.user_id = ?1) x WHERE x.name IS NOT NULL GROUP BY x.sport, x.name ORDER BY count(*) DESC LIMIT 1000`, userId);
export const GET = handler(({ user }) => {
  const used = Object.fromEntries(TEXT.map((c) => [c, all<{ v: string }>(`SELECT ${c} AS v FROM bets WHERE user_id = ? AND ${c} IS NOT NULL GROUP BY ${c} ORDER BY count(*) DESC LIMIT 500`, user.id).map((r) => r.v)])) as Record<(typeof TEXT)[number], string[]>;
  const s = user.settings, merge = (a: string[], b: string[]) => [...new Set([...a, ...b])];
  return {
    settings: s, email: user.email, isOwner: user.isOwner,
    bankrolls: bankrollsOf(user.id).map((b) => ({ id: b.id, name: b.name, currency: b.currency, archived: !!b.archived, isDemo: !!b.is_demo })),
    bookmakers: all<{ id: number; name: string }>("SELECT id, name FROM bookmakers WHERE user_id = ? ORDER BY name", user.id),
    sport: merge(used.sport, s.sports), competition: merge(used.competition, s.competitions), country: used.country, market: used.market,
    tipster: merge(used.tipster, s.tipsters), category: merge(used.category, s.categories),
    tags: all<{ name: string }>("SELECT name FROM tags WHERE user_id = ? ORDER BY name", user.id).map((t) => t.name),
    markets: bySport(user.id, "market"), leagues: bySport(user.id, "competition"),
    presets: all<{ id: number; name: string; query: string }>("SELECT id, name, query FROM filter_presets WHERE user_id = ? ORDER BY name", user.id),
    betCount: get<{ n: number }>("SELECT count(*) AS n FROM bets WHERE user_id = ?", user.id)!.n,
    priced: usesPrices(user.id),
    demo: !!get("SELECT 1 FROM bankrolls WHERE user_id = ? AND is_demo = 1", user.id),
  };
});
