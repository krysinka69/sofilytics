/** data.bin, written by publish.mjs: the gzipped database with the bets. */
const tag = (r: Response) => r.headers.get("etag")?.replace(/^W\//, "") ?? null;
export async function download(): Promise<{ version: string | null; file: Uint8Array }> {
  try {
    const r = await fetch("/data.bin", { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return { version: tag(r), file: new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) };
  } catch (e) { throw new Error("The stats could not be loaded. Check your connection and reload the page.", { cause: e }); }
}
/** What the server calls the file it has now, without downloading it. */
export const newestVersion = async () => tag(await fetch("/data.bin", { method: "HEAD", cache: "no-store" }));
