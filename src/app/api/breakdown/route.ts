import { z } from "zod";
import { handler } from "@/lib/server/api";
import { breakdown, dailySeries, DIMENSIONS, groupBy, loadBets } from "@/lib/server/analytics";
import { rangeBounds } from "@/lib/server/ranges";
import { filterFromParams } from "@/lib/filters";
import { computeMetrics } from "@/lib/engine/metrics";

export const GET = handler(({ user, query }) => {
  const dims = z.array(z.enum(DIMENSIONS)).min(1).parse(query.getAll("dim"));
  const { bets, unconverted } = loadBets(user, filterFromParams(query), rangeBounds(filterFromParams(query), user.settings.timezone));
  const edges = query.get("edges")?.split(",").map((x) => x.trim()).filter(Boolean).map(Number);
  const o = { edges, series: query.get("series") === "1" };
  return {
    currency: user.settings.currency, unconverted, metrics: computeMetrics(bets), series: dailySeries(bets),
    dims: Object.fromEntries(dims.map((d) => [d, breakdown(user, bets, d, o)])),
    clvByMonth: [...groupBy(bets.filter((b) => b.clv !== null), (b) => b.local.month)].map(([month, g]) => { const m = computeMetrics(g); return { month, avg: m.avgClv, weighted: m.weightedClv, beat: m.beatClosing, n: g.length }; }),
  };
});
