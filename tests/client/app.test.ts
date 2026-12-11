// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { startApp } from "../../src/client/app";
import type { AppSocket } from "../../src/client/app";
import { MESSAGES } from "../../src/shared/messages";
import { getSavedRoom, saveRoom } from "../../src/client/session";
import type {
  DayView,
  HidingView,
  HuntView,
  LobbyView,
  PublicPlayer,
  VerdictView,
} from "../../src/shared/protocol";

// A fake socket: records what the app emits and lets the test fire events.
function fakeSocket() {
  const handlers: Record<string, (arg?: unknown) => void> = {};
  const emitted: [string, ...unknown[]][] = [];
  const socket = {
    on(event: string, handler: (arg?: unknown) => void) {
      handlers[event] = handler;
    },
    emit(event: string, ...args: unknown[]) {
      emitted.push([event, ...args]);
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

function buttonLabels(container: HTMLElement): string[] {
  return [...container.querySelectorAll("button")].map((button) => button.textContent ?? "");
}

function clickButton(container: HTMLElement, label: string): void {
  const target = [...container.querySelectorAll("button")].find((button) => button.textContent === label);
  expect(target, `button "${label}"`).toBeDefined();
  target!.click();
}

function fourPlayers(): PublicPlayer[] {
  return [
    { id: "p1", name: "Alice", seat: 1, connected: true, alive: true, isHost: true, location: "well" },
    { id: "p2", name: "Bruno", seat: 2, connected: true, alive: true, isHost: false, location: "forge" },
    { id: "p3", name: "Chloe", seat: 3, connected: true, alive: true, isHost: false, location: "chapel" },
    { id: "p4", name: "Dario", seat: 4, connected: true, alive: true, isHost: false, location: "mill" },
  ];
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

  it("wires lobby, hiding, hunt, day and verdict views and replaces old buttons at each phase", () => {
    const { socket, emitted, fire } = fakeSocket();
    startApp(root, socket, "tok-a");
    const players = fourPlayers();

    fire("view", {
      code: "KXQR",
      phase: "lobby",
      you: { id: "p1", role: null, alive: true, location: "well" },
      players,
      canStart: true,
      canSkip: false,
    } satisfies LobbyView);
    expect(buttonLabels(root)).toEqual(["Lancer la partie"]);
    clickButton(root, "Lancer la partie");
    expect(emitted.splice(0)).toEqual([["round:start"]]);

    const nightPlayers = players.map((player) => (
      player.id === "p1" ? player : { ...player, location: null }
    ));
    fire("view", {
      code: "KXQR",
      phase: "hiding",
      you: { id: "p1", role: "werewolf", alive: true, location: "well" },
      players: nightPlayers,
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    } satisfies HidingView);
    expect(buttonLabels(root)).toEqual(["Puits", "Forge", "Chapelle", "Moulin"]);
    clickButton(root, "Puits");
    expect(emitted.splice(0)).toEqual([["night:hide", { location: "well" }]]);

    fire("view", {
      code: "KXQR",
      phase: "hunt",
      you: { id: "p1", role: "werewolf", alive: true, location: "well" },
      players: nightPlayers,
      canSkip: false,
      hidingSpots: [
        { playerId: "p1", location: "well" },
        { playerId: "p2", location: "forge" },
        { playerId: "p3", location: "chapel" },
        { playerId: "p4", location: "mill" },
      ],
    } satisfies HuntView);
    expect(buttonLabels(root)).toEqual(["Dévorer Bruno", "Dévorer Chloe", "Dévorer Dario"]);
    clickButton(root, "Dévorer Bruno");
    expect(emitted.splice(0)).toEqual([["night:hunt", { victimId: "p2" }]]);

    const dayPlayers = players.map((player) => {
      if (player.id === "p2") return { ...player, alive: false, location: "forge" as const };
      if (player.id === "p4") return { ...player, connected: false };
      return player;
    });
    fire("view", {
      code: "KXQR",
      phase: "day",
      you: { id: "p1", role: "werewolf", alive: true, location: "well" },
      players: dayPlayers,
      canSkip: true,
      victimId: "p2",
      bodyLocation: "forge",
      clues: { yourHidingSpot: "well", sharedWith: [], sawLeave: null, witnessed: null },
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    } satisfies DayView);
    expect(buttonLabels(root)).toEqual([
      "Voter contre Chloe",
      "Voter contre Dario",
      "Passer les joueurs absents",
    ]);
    clickButton(root, "Voter contre Chloe");
    expect(emitted.splice(0)).toEqual([["day:vote", { targetId: "p3" }]]);
    clickButton(root, "Passer les joueurs absents");
    expect(emitted.splice(0)).toEqual([["host:skip"]]);

    fire("view", {
      code: "KXQR",
      phase: "verdict",
      you: { id: "p1", role: "werewolf", alive: true, location: "well" },
      players: dayPlayers,
      canSkip: false,
      outcome: "werewolf",
      eliminatedId: "p3",
      victimId: "p2",
      bodyLocation: "forge",
      roles: [
        { playerId: "p1", role: "werewolf" },
        { playerId: "p2", role: "villager" },
        { playerId: "p3", role: "villager" },
        { playerId: "p4", role: "villager" },
      ],
      nightLocations: [
        { playerId: "p1", location: "well" },
        { playerId: "p2", location: "forge" },
        { playerId: "p3", location: "chapel" },
        { playerId: "p4", location: "mill" },
      ],
      votes: [
        { voterId: "p1", targetId: "p3" },
        { voterId: "p3", targetId: "p1" },
        { voterId: "p4", targetId: null },
      ],
    } satisfies VerdictView);
    expect(buttonLabels(root)).toEqual([]);
  });

  it("shows a reconnecting notice on an involuntary disconnect while in a room", () => {
    const { socket, fire } = fakeSocket();
    startApp(root, socket, "tok-a");
    fire("view", lobby("NEWR"));
    fire("disconnect", "transport close");

    const alert = root.querySelector<HTMLElement>("[role='alert']");
    expect(alert?.hidden).toBe(false);
    expect(alert?.textContent).toBe("Connexion perdue, reconnexion en cours...");
  });
});
