/** Catches up the online copy with whatever changed while the app was off. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("./lib/server/online")).onlineChanged(5_000);
}
