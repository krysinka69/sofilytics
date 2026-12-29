import { defineConfig } from "vitest/config";
const at = (p: string) => new URL(p, import.meta.url).pathname;
export default defineConfig({
  resolve: { alias: { "@": at("./src"), "server-only": at("./tests/empty.ts") } },
  test: { environment: "node", include: ["tests/**/*.test.ts"], env: { TRACKER_DB: ":memory:" } },
});
