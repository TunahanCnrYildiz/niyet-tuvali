/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Serves api/intent.ts during `vite dev`, so local runs match the Vercel function.
function localApi(): Plugin {
  return {
    name: "local-api",
    configureServer(server) {
      server.middlewares.use("/api/intent", async (req, res) => {
        const mod = await server.ssrLoadModule("/api/intent.ts");
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        if (req.method === "GET") {
          const r: Response = mod.GET();
          res.end(await r.text());
          return;
        }
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const { status, body } = await mod.handleIntent(raw);
        res.statusCode = status;
        res.end(JSON.stringify(body));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Server-side keys (no VITE_ prefix) for the local API only; they are not exposed to the bundle.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return {
    plugins: [react(), localApi()],
    // `npm test` runs the free offline suite; `npm run eval` (mode "eval") runs the live model eval.
    test: { include: mode === "eval" ? ["tests/eval/**/*.test.ts"] : ["tests/unit/**/*.test.ts"] },
  };
});
