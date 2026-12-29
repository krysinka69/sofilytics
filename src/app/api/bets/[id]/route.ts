import { z } from "zod";
import { handler, intParam } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { applyStatus, betSchema, deleteBets, duplicateBet, getBet, saveBet } from "@/lib/server/bets";
import { STATUSES } from "@/lib/engine/settle";
import { parseDecimal, toMinor } from "@/lib/engine/money";

export const GET = handler(({ user, params }) => getBet(user.id, intParam(params.id)));
export const PUT = handler(async ({ user, req, params }) => getBet(user.id, saveBet(user.id, betSchema.parse(await req.json()), intParam(params.id))));
export const DELETE = handler(({ user, params }) => {
  if (!deleteBets(user.id, [intParam(params.id)])) throw new UserError("That bet no longer exists.", 404);
});
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("duplicate") }),
  z.object({ action: z.literal("settle"), status: z.enum(STATUSES), cashout: z.string().optional() }),
]);
export const POST = handler(async ({ user, req, params }) => {
  const id = intParam(params.id), body = action.parse(await req.json());
  if (body.action === "duplicate") return { id: duplicateBet(user.id, id) };
  const bet = getBet(user.id, id);
  applyStatus(bet, body.status);
  if (body.status === "cashed_out") {
    const amount = parseDecimal(body.cashout);
    if (!amount || amount.lt(0)) throw new UserError("Enter the amount you cashed out for.");
    bet.cashout = toMinor(amount);
  }
  return getBet(user.id, saveBet(user.id, bet, id));
});
