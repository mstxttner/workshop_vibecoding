import { describe, expect, it } from "vitest";
import config from "../vite.config";

describe("vite.config", () => {
  it("allows only temporary Cloudflare tunnel hosts in dev", () => {
    expect(config.server?.allowedHosts).toEqual([".trycloudflare.com"]);
  });
});
