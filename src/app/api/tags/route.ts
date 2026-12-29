import { z } from "zod";
import { handler } from "@/lib/server/api";
import { run } from "@/lib/server/db";
export const POST = handler(async ({ user, req }) => { run("INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)", user.id, z.object({ name: z.string().trim().min(1).max(60) }).parse(await req.json()).name); });
export const DELETE = handler(({ user, query }) => { run("DELETE FROM tags WHERE user_id = ? AND name = ?", user.id, query.get("name") ?? ""); });
