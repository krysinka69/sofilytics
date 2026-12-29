import { z } from "zod";
import { handler, intParam } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { assertOwned } from "@/lib/server/bets";
import { setAccounts } from "@/lib/server/cash";
import { run } from "@/lib/server/db";
import { parseMoney } from "@/lib/import/cash";
import { toMinor } from "@/lib/engine/money";

const body = z.object({ accounts: z.array(z.object({ bookmakerId: z.number().int(), name: z.string().max(80), inAccount: z.string() })).max(200) });
export const POST = handler(async ({ user, req, params }) => {
  const id = intParam(params.id), { accounts } = body.parse(await req.json());
  assertOwned(user.id, "bankrolls", id);
  setAccounts(user, id, accounts.map(({ bookmakerId, name, inAccount }) => {
    const amount = inAccount.trim() ? parseMoney(inAccount) : null;
    if (inAccount.trim() && (!amount || amount.isNegative() || amount.gt(1e10))) throw new UserError(`The amount at ${name} must be a number.`);
    return { bookmakerId, inAccount: amount && toMinor(amount) };
  }));
});
export const DELETE = handler(({ user, params, query }) => {
  if (!run("DELETE FROM balance_checks WHERE id = ? AND bankroll_id = ? AND user_id = ?", Number(query.get("check")), intParam(params.id), user.id).changes) throw new UserError("That check no longer exists.", 404);
});
