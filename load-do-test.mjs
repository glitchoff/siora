import { createServer } from "vite";

const server = await createServer({
  configFile: "D:/Projects/Crucials/siora-ai/vite.config.ts",
  server: { middlewareMode: true },
  logLevel: "error",
  env: { configFile: false },
});

try {
  const mod = await server.ssrLoadModule("/src/lib/chat/chat-generation.ts");
  console.log("OK exports:", Object.keys(mod));
} catch (err) {
  console.error("FAILED to load chat-generation.ts");
  console.error(err?.stack ?? String(err));
}
await server.close();
process.exit(0);