import { GET as bets } from "@/app/api/bets/route";
import { GET as bookmakers } from "@/app/api/bookmakers/route";
import { GET as breakdown } from "@/app/api/breakdown/route";
import { GET as options } from "@/app/api/options/route";
import { GET as overview } from "@/app/api/overview/route";
import { get } from "@/lib/server/db";
import type { User } from "@/lib/server/auth";
import { settingsSchema } from "@/lib/settings";

/** Stands in for src/lib/request.ts: answers the pages here in the browser, with the same code the app's server runs. */
type Route = (a: { user: User; query: URLSearchParams }) => unknown;
const ROUTES = { "/api/bets": bets, "/api/bookmakers": bookmakers, "/api/breakdown": breakdown, "/api/options": options, "/api/overview": overview, "/api/published": () => get("SELECT at FROM published") } as unknown as Record<string, Route>;

/** The theme and the columns can differ on each device, so they are remembered there. */
const LOOK = "sofilytics-look", LOCAL = ["theme", "columns"];
const look = (): Record<string, unknown> => { try { return JSON.parse(localStorage.getItem(LOOK) ?? "{}"); } catch { return {}; } };
export function user(): User {
  const row = get<{ id: number; settings: string }>("SELECT id, settings FROM users")!, published = JSON.parse(row.settings);
  const mine = settingsSchema.safeParse({ ...published, ...look() });
  return { id: row.id, email: "", isOwner: false, settings: mine.success ? mine.data : settingsSchema.parse(published) };
}

export async function request(url: string, init?: RequestInit): Promise<Response> {
  const { pathname, searchParams: query } = new URL(url, location.origin), method = init?.method ?? "GET";
  try {
    if (method === "GET" && ROUTES[pathname]) return Response.json(await ROUTES[pathname]({ user: user(), query }));
    if (method === "PUT" && pathname === "/api/settings") {
      const change = Object.entries(JSON.parse(String(init?.body))).filter(([k]) => LOCAL.includes(k));
      try { localStorage.setItem(LOOK, JSON.stringify({ ...look(), ...Object.fromEntries(change) })); } catch { /* not kept in a private window */ }
      return Response.json(user().settings);
    }
    return Response.json({ error: "This copy is only for viewing. Make changes in Sofilytics on your Mac." }, { status: 403 });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "This could not be worked out. Reload the page to try again." }, { status: 500 });
  }
}
