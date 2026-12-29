import { z } from "zod";
import { handler } from "@/lib/server/api";
import { answerSync, startSync, syncStatus } from "@/lib/server/sync";
import { SYNC_SOURCES, type SyncSource } from "@/lib/bookmakers";

const keys = SYNC_SOURCES.map((s) => s[0]) as [SyncSource, ...SyncSource[]];
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), sources: z.array(z.enum(keys)).min(1, "Choose at least one source"), bankrollId: z.number().int(), days: z.number().int().min(1).max(730).nullable() }),
  z.object({ action: z.enum(["continue", "skip"]), source: z.enum(keys) }),
  z.object({ action: z.literal("cancel") }),
]);
export const GET = handler(({ user }) => syncStatus(user));
export const POST = handler(async ({ user, req }) => {
  const b = schema.parse(await req.json());
  if (b.action === "start") startSync(user, b.sources, b.bankrollId, b.days); else answerSync(user, b.action, b.action === "cancel" ? undefined : b.source);
  return syncStatus(user);
});
