import path from "node:path";
import { defineConfig } from "vite";

const here = import.meta.dirname, src = path.join(here, "../src"), shim = (name) => path.join(here, "shims", name);
/** The app's own pages and routes, with the few parts that need a server swapped for ones that run in the browser. */
export default defineConfig({
  root: here,
  define: { "process.env.NEXT_PUBLIC_VIEW_ONLY": JSON.stringify("1") },
  resolve: {
    alias: [
      { find: /^(\.|@\/lib\/server)\/db$/, replacement: shim("db.ts") },
      { find: /^(\.|@\/lib\/server)\/auth$/, replacement: shim("auth.ts") },
      { find: "@/lib/server/api", replacement: shim("route.ts") },
      { find: "@/lib/request", replacement: path.join(here, "request.ts") },
      { find: "next/link", replacement: shim("link.tsx") },
      { find: "next/navigation", replacement: shim("navigation.ts") },
      { find: "node:crypto", replacement: shim("node-crypto.ts") },
      { find: "server-only", replacement: shim("empty.ts") },
      { find: /^@\//, replacement: `${src}/` },
    ],
  },
  build: { outDir: "dist", emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 1500,
    // "use client" means something to Next.js only.
    rolldownOptions: { onwarn: (w, warn) => { if (w.code !== "MODULE_LEVEL_DIRECTIVE") warn(w); } } },
});
