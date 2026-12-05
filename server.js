


import dns from'dns';

dns.setServers(['8.8.8.8', '1.1.1.1']);

var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { pathToFileURL } from "url";
import { initDatabase } from "./server/db.js";
import { realtimeHub } from "./server/realtime.js";
import { createApiRouter } from "./server/routes.js";
import { ValidationError } from "./server/security.js";
const BACKEND_DIR = import.meta.dirname;
dotenv.config({ path: path.resolve(BACKEND_DIR, ".env") });
dotenv.config();
async function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    const origin = req.headers.origin;
    const appUrl = process.env.APP_URL?.trim();
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    if (origin && (origin === appUrl || typeof host === "string" && origin.endsWith(`://${host}`))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "256kb" }));
  await initDatabase();
  app.use("/api", createApiRouter());
  app.use((err, _req, res, _next) => {
    if (err instanceof ValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    if (err && typeof err === "object" && "type" in err && err.type === "entity.parse.failed") {
      res.status(400).json({ error: "Malformed JSON body." });
      return;
    }
    res.status(500).json({ error: "Internal server error." });
  });
  return app;
}
__name(createApp, "createApp");
const isDirectExecution = typeof process !== "undefined" && Array.isArray(process.argv) && process.argv[1] && (process.argv[1].endsWith("server.js") || process.argv[1].endsWith("server.js"));
if (isDirectExecution) {
  (async () => {
    const app = await createApp();
    const server = http.createServer(app);
    realtimeHub.attach(server);
    const frontendRoot = path.resolve(BACKEND_DIR, "../frontend");
    const frontendDist = path.resolve(frontendRoot, "dist");
    const isProd = process.env.NODE_ENV === "production";
    const frontendViteEntry = path.join(frontendRoot, "node_modules/vite/dist/node/index.js");
    if (!isProd && fs.existsSync(path.join(frontendRoot, "vite.config.js")) && fs.existsSync(frontendViteEntry)) {
      const viteModule = await import(pathToFileURL(frontendViteEntry).href);
      const vite = await viteModule.createServer({
        root: frontendRoot,
        configFile: path.join(frontendRoot, "vite.config.js"),
        server: { middlewareMode: true },
        appType: "spa"
      });
      app.use(vite.middlewares);
    } else if (fs.existsSync(path.join(frontendDist, "index.html"))) {
      app.use(express.static(frontendDist));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(frontendDist, "index.html"));
      });
    } else {
      app.get("/", (_req, res) => {
        res.json({ ok: true, service: "Sahulat Backend API" });
      });
    }
    const port = Number(process.env.PORT) || 3e3;
    server.listen(port, "0.0.0.0", () => {
      console.log(`Sahulat full-stack server running on http://0.0.0.0:${port}`);
    });
  })();
}
export {
  createApp
};
