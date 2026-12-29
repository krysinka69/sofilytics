import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { handler } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { run } from "@/lib/server/db";

export const GET = handler(({ user }) => {
  if (!user.isOwner) throw new UserError("Only the first account can download the database.", 403);
  const dir = mkdtempSync(path.join(tmpdir(), "tracker-"));
  try {
    const file = path.join(dir, "backup.db");
    run("VACUUM INTO ?", file);
    return new Response(readFileSync(file), { headers: { "content-type": "application/vnd.sqlite3", "content-disposition": `attachment; filename="tracker-${new Date().toISOString().slice(0, 10)}.db"` } });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
