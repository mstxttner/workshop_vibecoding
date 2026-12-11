import { defineConfig } from "vite";
import { attachGame } from "./src/server/socket";

export default defineConfig({
  server: {
    // Allow temporary Cloudflare quick-tunnel URLs during local dev; keep everything else blocked.
    allowedHosts: [".trycloudflare.com"],
  },
  plugins: [
    {
      name: "loup-garou-server",
      configureServer(server) {
        if (server.httpServer) {
          attachGame(server.httpServer);
        }
      },
    },
  ],
});
