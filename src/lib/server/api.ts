import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { currentUser, UserError, type User } from "./auth";
import { onlineChanged } from "./online";

/** These never change a bet themselves. A sync reports what it saved when it ends. */
const UNCHANGED = new Set(["/api/sync", "/api/export", "/api/online"]);
type Ctx = { params: Promise<Record<string, string>> };
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** The server can open browser windows, so only pages it served itself on this computer may call it. */
export function checkOrigin(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  if (!LOCAL.test(host) && !(process.env.TRACKER_ALLOWED_HOSTS ?? "").split(",").includes(host)) throw new UserError("Unknown host.", 403);
  if (req.method === "GET") return;
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== host) throw new UserError("Cross-site request refused.", 403);
}

export function failure(e: unknown): NextResponse {
  if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof ZodError) {
    const fields = Object.fromEntries(e.issues.map((i) => [i.path.join("."), i.message]));
    const first = e.issues[0];
    return NextResponse.json({ error: `${first.path.length && first.code !== "custom" ? first.path.join(".") + ": " : ""}${first.message}`, fields }, { status: 400 });
  }
  if (e instanceof SyntaxError) return NextResponse.json({ error: "The request was not valid JSON." }, { status: 400 });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong on the server. The details are in its log." }, { status: 500 });
}

export function handler(fn: (a: { user: User; req: NextRequest; params: Record<string, string>; query: URLSearchParams }) => unknown) {
  return async (req: NextRequest, ctx: Ctx) => {
    try {
      checkOrigin(req);
      const user = await currentUser();
      if (!user) throw new UserError("Sign in first.", 401);
      const result = await fn({ user, req, params: await ctx.params, query: req.nextUrl.searchParams });
      if (req.method !== "GET" && !UNCHANGED.has(req.nextUrl.pathname)) onlineChanged();
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (e) {
      return failure(e);
    }
  };
}
export const intParam = (v: string) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new UserError("Not found.", 404);
  return n;
};
