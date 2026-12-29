import { handler } from "@/lib/server/api";
import { betSchema, listBets, getBet, saveBet } from "@/lib/server/bets";
import { filterFromParams } from "@/lib/filters";

export const GET = handler(({ user, query }) => listBets(user, filterFromParams(query), {
  sort: query.get("sort") ?? undefined, dir: query.get("dir") ?? undefined, page: Number(query.get("page")) || 1, size: Number(query.get("size")) || undefined,
}));
export const POST = handler(async ({ user, req }) => getBet(user.id, saveBet(user.id, betSchema.parse(await req.json()))));
