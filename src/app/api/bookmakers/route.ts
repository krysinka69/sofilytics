import { z } from "zod";
import { handler } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { all, get, run } from "@/lib/server/db";
import { assertOwned } from "@/lib/server/bets";
import { accountTotals, bankrollsOf, dailySeries, groupBy, loadBets } from "@/lib/server/analytics";
import { computeMetrics } from "@/lib/engine/metrics";

export const GET = handler(({ user }) => {
  const { bets, unconverted } = loadBets(user, {}), groups = groupBy(bets, (b) => b.bookmaker), accounts = new Map(accountTotals(user, bankrollsOf(user.id).filter((r) => !r.archived)).map((a) => [a.id, a.available]));
  const rows = all<{ id: number; name: string }>("SELECT id, name FROM bookmakers WHERE user_id = ? ORDER BY name", user.id).map((m) => {
    const g = groups.get(m.name) ?? [], series = dailySeries(g, "week").map((p) => ({ date: p.date, cumulative: p.cumulative }));
    return { ...m, metrics: computeMetrics(g), series, balance: accounts.get(m.id) ?? null };
  });
  return { currency: user.settings.currency, unconverted, bookmakers: rows.sort((a, b) => b.metrics.bets - a.metrics.bets) };
});
const body = z.object({ name: z.string().trim().min(1, "Enter a name").max(80) });
export const POST = handler(async ({ user, req }) => {
  const { name } = body.parse(await req.json());
  if (get("SELECT 1 FROM bookmakers WHERE user_id = ? AND name = ?", user.id, name)) throw new UserError("You already have a bookmaker with that name.");
  return { id: Number(run("INSERT INTO bookmakers (user_id, name) VALUES (?, ?)", user.id, name).lastInsertRowid) };
});
export const PUT = handler(async ({ user, req }) => {
  const { id, name } = body.extend({ id: z.number().int() }).parse(await req.json());
  assertOwned(user.id, "bookmakers", id);
  if (get("SELECT 1 FROM bookmakers WHERE user_id = ? AND name = ? AND id <> ?", user.id, name, id)) throw new UserError("You already have a bookmaker with that name.");
  run("UPDATE bookmakers SET name = ? WHERE id = ?", name, id);
});
export const DELETE = handler(({ user, query }) => {
  const id = Number(query.get("id"));
  assertOwned(user.id, "bookmakers", id);
  run("DELETE FROM bookmakers WHERE id = ?", id); // its bets stay, without a bookmaker
});
