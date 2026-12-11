import { defineConfig } from "vite";
import { attachGame } from "./src/server/socket";

export default defineConfig({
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
