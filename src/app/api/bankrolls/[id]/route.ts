import { handler, intParam } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { all, get, run } from "@/lib/server/db";
import { assertOwned } from "@/lib/server/bets";
import { balanceSeries } from "@/lib/server/analytics";
import { bankrollBody } from "@/lib/server/bankroll-schema";

export const GET = handler(({ user, params }) => {
  const id = intParam(params.id);
  assertOwned(user.id, "bankrolls", id);
  return {
    ...balanceSeries(user, [id]), currency: user.settings.currency,
    checks: all("SELECT id, at, amount FROM balance_checks WHERE bankroll_id = ? ORDER BY at DESC, id DESC", id),
    imports: all("SELECT batch, count(*) AS n, min(at) AS first, max(at) AS last FROM transactions WHERE bankroll_id = ? AND batch IS NOT NULL GROUP BY batch ORDER BY batch DESC", id),
    transactions: all("SELECT t.id, t.kind, t.label, t.amount, t.at, t.note, t.outside, t.replaced_by IS NOT NULL AS replaced, m.name AS bookmaker FROM transactions t LEFT JOIN bookmakers m ON m.id = t.bookmaker_id WHERE t.bankroll_id = ? ORDER BY t.at DESC, t.id DESC", id),
  };
});
export const PUT = handler(async ({ user, req, params }) => {
  const id = intParam(params.id), b = bankrollBody.parse(await req.json());
  assertOwned(user.id, "bankrolls", id);
  if (get("SELECT 1 FROM bankrolls WHERE user_id = ? AND name = ? AND id <> ?", user.id, b.name, id)) throw new UserError("You already have a bankroll with that name.");
  const old = get<{ currency: string }>("SELECT currency FROM bankrolls WHERE id = ?", id)!;
  if (old.currency !== b.currency && get("SELECT 1 FROM bets WHERE bankroll_id = ? UNION SELECT 1 FROM transactions WHERE bankroll_id = ?", id, id)) throw new UserError("The currency can only change while the bankroll is empty.");
  run("UPDATE bankrolls SET name = ?, currency = ?, initial_balance = ?, archived = ? WHERE id = ?", b.name, b.currency, b.initialBalance, +b.archived, id);
});
export const DELETE = handler(({ user, params, query }) => {
  const id = intParam(params.id);
  assertOwned(user.id, "bankrolls", id);
  const { n } = get<{ n: number }>("SELECT count(*) AS n FROM bets WHERE bankroll_id = ?", id)!;
  if (n && Number(query.get("bets")) !== n) throw new UserError(`This bankroll holds ${n} bets. Confirm that they should be deleted too.`, 409);
  if (get<{ n: number }>("SELECT count(*) AS n FROM bankrolls WHERE user_id = ?", user.id)!.n === 1) throw new UserError("Keep at least one bankroll.");
  run("DELETE FROM bankrolls WHERE id = ?", id);
});
