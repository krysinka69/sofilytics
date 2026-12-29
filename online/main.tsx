import { StrictMode, useEffect, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { usePathname } from "next/navigation";
import { mutate } from "swr";
import "@/app/globals.css";
import { AnalyticsPage } from "@/components/analytics-page";
import { BetsPage } from "@/components/bets-page";
import { BookmakersPage } from "@/components/bookmakers-page";
import { HedgePage } from "@/components/hedge-page";
import { OverviewPage } from "@/components/overview";
import { Shell } from "@/components/shell";
import { APP } from "@/lib/brand";
import { download, newestVersion } from "./data";
import { user } from "./request";
import { load } from "./shims/db";

// A page added here also needs a line in public/_redirects.
const PAGES: Record<string, [string, ComponentType]> = {
  "/": ["Overview", OverviewPage], "/bets": ["Bets", BetsPage], "/analytics": ["Analytics", AnalyticsPage],
  "/bookmakers": ["Bookmakers", BookmakersPage], "/hedge": ["Hedge", HedgePage],
};
function App() {
  const path = usePathname(), known = PAGES[path], [title, Page] = known ?? PAGES["/"];
  useEffect(() => { if (known) document.title = `${title} · ${APP}`; else history.replaceState(null, "", "/"); }, [known, title]);
  return <Shell><Page /></Shell>;
}

const root = createRoot(document.getElementById("app")!);
const show = (page: React.ReactNode) => root.render(<StrictMode>{page}</StrictMode>);
/** An open page picks up new bets by itself: every few minutes, and when you come back to it. */
function follow(version: string | null) {
  let last = Date.now(), busy = false;
  const look = async () => {
    if (busy || document.hidden || Date.now() - last < 60_000) return;
    busy = true; last = Date.now();
    try {
      if (await newestVersion() === version) return;
      const next = await download();
      await load(next.file); version = next.version; await mutate(() => true);
    } catch { /* offline: the bets already here stay on screen */ } finally { busy = false; }
  };
  setInterval(look, 180_000); document.addEventListener("visibilitychange", look);
}
async function start() {
  const { file, version } = await download();
  await load(file);
  document.documentElement.dataset.theme = user().settings.theme;
  show(<App />); follow(version);
}
start().catch((e: Error) => { console.error(e); show(<main className="gutter py-24"><p role="alert">{e.message}</p></main>); });
