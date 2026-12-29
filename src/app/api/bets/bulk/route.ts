import { z } from "zod";
import { handler } from "@/lib/server/api";
import { bulkSchema, bulkUpdate, deleteBets, resolveTarget, targetSchema } from "@/lib/server/bets";
import { filterFromParams } from "@/lib/filters";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("delete"), target: targetSchema }),
  z.object({ action: z.literal("update"), target: targetSchema, change: bulkSchema }),
]);
export const POST = handler(async ({ user, req }) => {
  const body = schema.parse(await req.json());
  const ids = resolveTarget(user, body.target, filterFromParams);
  return { count: body.action === "delete" ? deleteBets(user.id, ids) : bulkUpdate(user.id, ids, body.change) };
});
