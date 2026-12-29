import { z } from "zod";
import { handler } from "@/lib/server/api";
import { filterFromParams, filterToParams } from "@/lib/filters";
import { run } from "@/lib/server/db";

const schema = z.object({ name: z.string().trim().min(1, "Enter a name").max(60), query: z.string().max(10_000) });
export const POST = handler(async ({ user, req }) => {
  const b = schema.parse(await req.json()), query = filterToParams(filterFromParams(new URLSearchParams(b.query))).toString();
  run("INSERT INTO filter_presets (user_id, name, query) VALUES (?,?,?) ON CONFLICT DO UPDATE SET query = excluded.query", user.id, b.name, query);
});
export const DELETE = handler(({ user, query }) => { run("DELETE FROM filter_presets WHERE id = ? AND user_id = ?", Number(query.get("id")), user.id); });
