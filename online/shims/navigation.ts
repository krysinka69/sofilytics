import { useMemo, useSyncExternalStore } from "react";

/** Stands in for next/navigation. The app writes the address itself with history.replaceState, which the browser doesn't announce. */
const MOVED = "address-changed";
for (const name of ["pushState", "replaceState"] as const) {
  const original = history[name];
  history[name] = function (...a: Parameters<typeof original>) { original.apply(history, a); dispatchEvent(new Event(MOVED)); };
}
const subscribe = (changed: () => void) => {
  addEventListener(MOVED, changed); addEventListener("popstate", changed);
  return () => { removeEventListener(MOVED, changed); removeEventListener("popstate", changed); };
};
export const usePathname = () => useSyncExternalStore(subscribe, () => location.pathname.replace(/\/+$/, "") || "/");
export function useSearchParams() {
  const query = useSyncExternalStore(subscribe, () => location.search);
  return useMemo(() => new URLSearchParams(query), [query]);
}
