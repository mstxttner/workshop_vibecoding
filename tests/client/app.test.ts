// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { startApp } from "../../src/client/app";
import type { AppSocket } from "../../src/client/app";
import { MESSAGES } from "../../src/shared/messages";
import { getSavedRoom, saveRoom } from "../../src/client/session";
import type { HidingView, LobbyView } from "../../src/shared/protocol";

// A fake socket: records what the app emits and lets the test fire events.
function fakeSocket() {
  const handlers: Record<string, (arg?: unknown) => void> = {};
  const emitted: [string, unknown][] = [];
  const socket = {
    on(event: string, handler: (arg?: unknown) => void) {
      handlers[event] = handler;
    },
    emit(event: string, payload?: unknown) {
      emitted.push([event, payload]);
    },
  };
  return {
    socket: socket as unknown as AppSocket,
    emitted,
    fire(event: string, arg?: unknown) {
      handlers[event]?.(arg);
    },
  };
}

function lobby(code: string): LobbyView {
  return {
    phase: "lobby",
    code,
    you: { id: "p1", role: null, alive: true, location: "well" },
    players: [
      { id: "p1", name: "Alice", seat: 1, connected: true, alive: true, isHost: true, location: "well" },
    ],
    canSkip: false,
    canStart: false,
  };
}

let root: HTMLElement;

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById("app")!;
});

describe("app start-up and automatic re-join (review remark on lot U)", () => {
  it("shows the home forms at once when no room is saved", () => {
    const { socket } = fakeSocket();
    startApp(root, socket, "tok-a");
    expect(root.querySelectorAll("form").length).toBe(2);
  });

  it("shows no form while re-joining a saved room, then sends the join", () => {
    saveRoom("OLDR", "Alice");
    const { socket, emitted, fire } = fakeSocket();
    startApp(root, socket, "tok-a");
    expect(root.querySelectorAll("form").length).toBe(0);
    expect(root.textContent).toContain("OLDR");
    fire("connect");
    expect(emitted).toEqual([["room:join", { code: "OLDR", name: "Alice", token: "tok-a" }]]);
  });

  it("falls back to the home forms with the error when the saved room is gone", () => {
    saveRoom("OLDR", "Alice");
    const { socket, fire } = fakeSocket();
    startApp(root, socket, "tok-a");
    fire("connect");
    fire("error", { message: MESSAGES.roomNotFound });
    expect(getSavedRoom()).toBeNull();
    expect(root.querySelectorAll("form").length).toBe(2);
    expect(root.textContent).toContain(MESSAGES.roomNotFound);
  });

  it("keeps a room created after a failed re-join", () => {
    saveRoom("OLDR", "Alice");
    const { socket, fire } = fakeSocket();
    startApp(root, socket, "tok-a");
    fire("connect");
    fire("error", { message: MESSAGES.roomNotFound });
    fire("view", lobby("NEWR"));
    expect(getSavedRoom()?.code).toBe("NEWR");
    expect(root.textContent).toContain("NEWR");
  });

  it("renders the hiding panel and sends the selected location", () => {
    const { socket, emitted, fire } = fakeSocket();
    startApp(root, socket, "tok-a");
    const room = lobby("NEWR");
    const hiding: HidingView = {
      code: room.code,
      phase: "hiding",
      you: { ...room.you, role: "villager" },
      players: room.players,
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    };
    fire("view", hiding);

    expect(root.textContent).toContain("Où te caches-tu ?");
    const well = [...root.querySelectorAll("button")].find((button) => button.textContent === "Puits");
    expect(well).toBeDefined();
    well?.click();
    expect(emitted).toEqual([["night:hide", { location: "well" }]]);
  });

  it("returns to the home screen and clears the saved room when the seat is taken over", () => {
    const { socket, fire } = fakeSocket();
    startApp(root, socket, "tok-a");
    const room = lobby("NEWR");
    fire("view", room);
    expect(root.querySelector("[data-action='start']")).not.toBeNull();
    fire("view", {
      code: room.code,
      phase: "hiding",
      you: { ...room.you, role: "villager" },
      players: room.players,
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    } satisfies HidingView);
    expect(getSavedRoom()?.code).toBe("NEWR");
    expect(root.classList.contains("round-screen")).toBe(true);
    expect(root.querySelector("button.action")).not.toBeNull();

    fire("error", { message: MESSAGES.seatTaken });
    fire("disconnect", "io server disconnect");

    expect(getSavedRoom()).toBeNull();
    expect(root.classList.contains("round-screen")).toBe(false);
    expect(root.querySelectorAll("form")).toHaveLength(2);
    expect(root.querySelector("[data-action='start']")).toBeNull();
    expect(root.querySelector("button.action")).toBeNull();
    expect(root.querySelector("[role='alert']")?.textContent).toBe(MESSAGES.seatTaken);

    // Leaving the room state also prevents a later disconnect from replacing the message.
    fire("disconnect", "transport close");
    expect(root.querySelector("[role='alert']")?.textContent).toBe(MESSAGES.seatTaken);
  });
});
