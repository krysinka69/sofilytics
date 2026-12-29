import { cookies } from "next/headers";
import { handler } from "@/lib/server/api";
import { run } from "@/lib/server/db";
import { settingsSchema } from "@/lib/settings";
import { assertOwned } from "@/lib/server/bets";

export const PUT = handler(async ({ user, req }) => {
  const next = settingsSchema.parse({ ...user.settings, ...(await req.json()) });
  if (next.defaultBankrollId && next.defaultBankrollId !== user.settings.defaultBankrollId) assertOwned(user.id, "bankrolls", next.defaultBankrollId);
  if (next.defaultBookmakerId && next.defaultBookmakerId !== user.settings.defaultBookmakerId) assertOwned(user.id, "bookmakers", next.defaultBookmakerId);
  run("UPDATE users SET settings = ? WHERE id = ?", JSON.stringify(next), user.id);
  (await cookies()).set("tracker_theme", next.theme, { sameSite: "strict", path: "/", maxAge: 31_536_000 });
  return next;
});
