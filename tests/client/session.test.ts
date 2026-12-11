// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { clearSavedRoom, getSavedRoom, getToken, saveRoom } from "../../src/client/session";

describe("client session", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("creates a token once and reuses it in the same sessionStorage", () => {
    const first = getToken();
    const second = getToken();

    expect(first).toBeTruthy();
    expect(second).toBe(first);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBeGreaterThan(0);
  });

  it("saves and reads back the room code and player name", () => {
    expect(getSavedRoom()).toBeNull();

    saveRoom("kxqr", "Alice");

    expect(getSavedRoom()).toEqual({ code: "KXQR", name: "Alice" });
  });

  it("clears the saved room without discarding the session token", () => {
    const token = getToken();
    saveRoom("KXQR", "Bruno");

    clearSavedRoom();

    expect(getSavedRoom()).toBeNull();
    expect(getToken()).toBe(token);
  });
});
