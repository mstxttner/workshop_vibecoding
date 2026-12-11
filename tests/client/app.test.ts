// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { startApp } from "../../src/client/app";
import type { AppSocket, SceneFactory } from "../../src/client/app";
import type { LocationId } from "../../src/shared/locations";
import { MESSAGES } from "../../src/shared/messages";
import { getSavedRoom, saveRoom } from "../../src/client/session";
import type {
  DayView,
  HidingView,
  HuntView,
  LobbyView,
  PlayerView,
  PublicPlayer,
  VerdictView,
} from "../../src/shared/protocol";
import type { SceneHandlers, VillageScene } from "../../src/client/scene";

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

interface FakeSceneRecord {
  container: HTMLElement;
  updates: PlayerView[];
  disposedCount: number;
  clickLocation(location: LocationId): void;
}

// A fake 3D scene factory: lets jsdom tests verify lifecycle and clicks without WebGL.
function fakeSceneFactory() {
  const created: FakeSceneRecord[] = [];
  const createScene: SceneFactory = (container: HTMLElement, handlers: SceneHandlers): VillageScene => {
    const marker = document.createElement("div");
    marker.dataset.fakeCanvas = "true";
    container.appendChild(marker);

    const record: FakeSceneRecord = {
      container,
      updates: [],
      disposedCount: 0,
      clickLocation(location: LocationId) {
        handlers.onLocationClick(location);
      },
    };
    created.push(record);

    return {
      update(view: PlayerView) {
        record.updates.push(view);
      },
      dispose() {
        record.disposedCount += 1;
        marker.remove();
      },
    };
  };
  return { createScene, created };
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

function lobby(code: string, maxPlayers = 4): LobbyView {
  return {
    phase: "lobby",
    code,
    maxPlayers,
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
    const { createScene } = fakeSceneFactory();
    startApp(root, socket, "tok-a", createScene);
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
    const { createScene, created } = fakeSceneFactory();
    startApp(root, socket, "tok-a", createScene);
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
    expect(created).toHaveLength(1);

    fire("error", { message: MESSAGES.seatTaken });
    fire("disconnect", "io server disconnect");

    expect(created[0]!.disposedCount).toBe(1);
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
    const { createScene } = fakeSceneFactory();
    startApp(root, socket, "tok-a", createScene);
    const players = fourPlayers();

    fire("view", {
      code: "KXQR",
      phase: "lobby",
      maxPlayers: 4,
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
    const dayView: DayView = {
      code: "KXQR",
      phase: "day",
      you: { id: "p1", role: "werewolf", alive: true, location: "well" },
      players: dayPlayers,
      canSkip: true,
      victimId: "p2",
      bodyLocation: "forge",
      clues: { yourHidingSpot: "well", sharedWith: [], sawLeave: null, witnessed: null },
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    };
    fire("view", dayView);
    expect(buttonLabels(root)).toEqual([
      "Voter contre Chloe",
      "Voter contre Dario",
      "Passer les joueurs absents",
    ]);
    clickButton(root, "Voter contre Chloe");
    expect(emitted.splice(0)).toEqual([["day:vote", { targetId: "p3" }]]);
    fire("view", { ...dayView, votesCast: 1, yourVote: "p3" });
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

describe("3D village scene integration in app", () => {
  it("creates the scene once on the first round view and updates it on subsequent views", () => {
    const { socket, fire } = fakeSocket();
    const { createScene, created } = fakeSceneFactory();
    startApp(root, socket, "tok-a", createScene);

    const players = fourPlayers();
    fire("view", {
      code: "KXQR",
      phase: "lobby",
      maxPlayers: 4,
      you: { id: "p1", role: null, alive: true, location: "well" },
      players,
      canSkip: false,
      canStart: true,
    } satisfies LobbyView);
    expect(created).toHaveLength(0);

    const hiding: HidingView = {
      code: "KXQR",
      phase: "hiding",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players: players.map((p) => (p.id === "p1" ? p : { ...p, location: null })),
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    };
    fire("view", hiding);

    expect(created).toHaveLength(1);
    expect(created[0]!.updates).toEqual([hiding]);
    expect(created[0]!.container.querySelector("[data-fake-canvas='true']")).not.toBeNull();
    expect(root.contains(created[0]!.container)).toBe(true);

    const day: DayView = {
      code: "KXQR",
      phase: "day",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players: players.map((p) => (p.id === "p3" ? { ...p, alive: false, location: "chapel" as const } : p)),
      canSkip: false,
      victimId: "p3",
      bodyLocation: "chapel",
      clues: { yourHidingSpot: "well", sharedWith: [], sawLeave: null, witnessed: null },
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    };
    fire("view", day);

    // Still the same single scene instance, canvas preserved, panel updated.
    expect(created).toHaveLength(1);
    expect(created[0]!.updates).toEqual([hiding, day]);
    expect(created[0]!.container.querySelector("[data-fake-canvas='true']")).not.toBeNull();
    expect(root.textContent).toContain("Chloe a été retrouvé·e mort·e à la Chapelle.");
  });

  it("emits night:hide on a 3D click during hiding (only once) and day:move during day", () => {
    const { socket, emitted, fire } = fakeSocket();
    const { createScene, created } = fakeSceneFactory();
    startApp(root, socket, "tok-a", createScene);

    const players = fourPlayers();
    fire("view", {
      code: "KXQR",
      phase: "hiding",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players,
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    } satisfies HidingView);

    created[0]!.clickLocation("forge");
    expect(emitted.splice(0)).toEqual([["night:hide", { location: "forge" }]]);

    // Once the player has picked, clicking another location does nothing.
    fire("view", {
      code: "KXQR",
      phase: "hiding",
      you: { id: "p1", role: "villager", alive: true, location: "forge" },
      players,
      canSkip: false,
      yourHidingSpot: "forge",
      hiddenCount: 1,
    } satisfies HidingView);
    created[0]!.clickLocation("mill");
    expect(emitted).toEqual([]);

    // During day, a living player clicking a 3D location emits day:move.
    fire("view", {
      code: "KXQR",
      phase: "day",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players: players.map((p) => (p.id === "p2" ? { ...p, alive: false, location: "forge" as const } : p)),
      canSkip: false,
      victimId: "p2",
      bodyLocation: "forge",
      clues: { yourHidingSpot: "forge", sharedWith: [], sawLeave: null, witnessed: null },
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    } satisfies DayView);
    created[0]!.clickLocation("chapel");
    expect(emitted.splice(0)).toEqual([["day:move", { location: "chapel" }]]);

    // A dead player clicking a 3D location during day emits nothing.
    fire("view", {
      code: "KXQR",
      phase: "day",
      you: { id: "p2", role: "villager", alive: false, location: "forge" },
      players: players.map((p) => (p.id === "p2" ? { ...p, alive: false, location: "forge" as const } : p)),
      canSkip: false,
      victimId: "p2",
      bodyLocation: "forge",
      clues: null,
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    } satisfies DayView);
    created[0]!.clickLocation("mill");
    expect(emitted).toEqual([]);
  });

  it("disposes the scene when returning to the lobby and recreates it on a later round", () => {
    const { socket, fire } = fakeSocket();
    const { createScene, created } = fakeSceneFactory();
    startApp(root, socket, "tok-a", createScene);

    const players = fourPlayers();
    fire("view", {
      code: "KXQR",
      phase: "hiding",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players,
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    } satisfies HidingView);
    expect(created).toHaveLength(1);
    expect(created[0]!.disposedCount).toBe(0);

    fire("view", lobby("NEWR"));
    expect(created[0]!.disposedCount).toBe(1);
    expect(root.classList.contains("round-screen")).toBe(false);
    expect(root.textContent).toContain("NEWR");

    fire("view", {
      code: "NEWR",
      phase: "hiding",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players,
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    } satisfies HidingView);
    expect(created).toHaveLength(2);
    expect(created[1]!.disposedCount).toBe(0);
  });

  it("keeps the round panel usable if the 3D scene fails to initialize", () => {
    const { socket, emitted, fire } = fakeSocket();
    let calls = 0;
    const failingFactory: SceneFactory = () => {
      calls += 1;
      throw new Error("WebGL unavailable");
    };
    startApp(root, socket, "tok-a", failingFactory);

    const players = fourPlayers();
    fire("view", {
      code: "KXQR",
      phase: "hiding",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players,
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    } satisfies HidingView);

    expect(calls).toBe(1);
    expect(root.querySelector(".stage-fallback")?.textContent).toBe(
      "La vue 3D n'est pas disponible sur ce navigateur.",
    );
    clickButton(root, "Puits");
    expect(emitted).toEqual([["night:hide", { location: "well" }]]);

    // Does not retry creating a broken WebGL context on every view update.
    fire("view", {
      code: "KXQR",
      phase: "hiding",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players,
      canSkip: false,
      yourHidingSpot: "well",
      hiddenCount: 1,
    } satisfies HidingView);
    expect(calls).toBe(1);
    expect(root.querySelector(".stage-fallback")?.textContent).toBe(
      "La vue 3D n'est pas disponible sur ce navigateur.",
    );
  });

  it("ignores a second click from 3D or panel until the next view or error arrives", () => {
    const { socket, emitted, fire } = fakeSocket();
    const { createScene, created } = fakeSceneFactory();
    startApp(root, socket, "tok-a", createScene);

    const players = fourPlayers();
    fire("view", {
      code: "KXQR",
      phase: "hiding",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players,
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    } satisfies HidingView);

    // Two quick clicks before the next view: only the first emits.
    created[0]!.clickLocation("forge");
    created[0]!.clickLocation("chapel");
    clickButton(root, "Puits");
    expect(emitted.splice(0)).toEqual([["night:hide", { location: "forge" }]]);

    // An error unlocks actions again.
    fire("error", { message: MESSAGES.wrongPhase });
    clickButton(root, "Puits");
    expect(emitted.splice(0)).toEqual([["night:hide", { location: "well" }]]);

    // A new view unlocks actions again (and locks between two day actions).
    const dayView: DayView = {
      code: "KXQR",
      phase: "day",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players: players.map((p) => (p.id === "p2" ? { ...p, alive: false, location: "forge" as const } : p)),
      canSkip: false,
      victimId: "p2",
      bodyLocation: "forge",
      clues: { yourHidingSpot: "well", sharedWith: [], sawLeave: null, witnessed: null },
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    };
    fire("view", dayView);

    clickButton(root, "Voter contre Chloe");
    created[0]!.clickLocation("mill");
    clickButton(root, "Voter contre Dario");
    expect(emitted.splice(0)).toEqual([["day:vote", { targetId: "p3" }]]);

    fire("view", { ...dayView, yourVote: "p3", votesCast: 1 });
    created[0]!.clickLocation("mill");
    expect(emitted.splice(0)).toEqual([["day:move", { location: "mill" }]]);
  });

  it("suspends panel and 3D actions on disconnect until a new view arrives after reconnect", () => {
    const { socket, emitted, fire } = fakeSocket();
    const { createScene, created } = fakeSceneFactory();
    startApp(root, socket, "tok-a", createScene);

    const players = fourPlayers();
    const dayView: DayView = {
      code: "KXQR",
      phase: "day",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players: players.map((p) => (p.id === "p2" ? { ...p, alive: false, location: "forge" as const } : p)),
      canSkip: false,
      victimId: "p2",
      bodyLocation: "forge",
      clues: { yourHidingSpot: "well", sharedWith: [], sawLeave: null, witnessed: null },
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    };
    fire("view", dayView);

    fire("disconnect", "transport close");
    clickButton(root, "Voter contre Chloe");
    created[0]!.clickLocation("chapel");
    expect(emitted).toEqual([]);

    // Reconnecting sends room:join, but actions stay suspended until the new view arrives.
    fire("connect");
    expect(emitted.splice(0)).toEqual([["room:join", { code: "KXQR", name: "Alice", token: "tok-a" }]]);
    clickButton(root, "Voter contre Chloe");
    created[0]!.clickLocation("chapel");
    expect(emitted).toEqual([]);

    // First view after reconnection re-enables both 3D and panel actions.
    fire("view", dayView);
    created[0]!.clickLocation("chapel");
    expect(emitted.splice(0)).toEqual([["day:move", { location: "chapel" }]]);

    fire("view", { ...dayView, you: { ...dayView.you, location: "chapel" } });
    clickButton(root, "Voter contre Chloe");
    expect(emitted.splice(0)).toEqual([["day:vote", { targetId: "p3" }]]);
  });

  it("sends chosen maxPlayers when creating a room and handles custom room-full errors", () => {
    const { socket, emitted, fire } = fakeSocket();
    startApp(root, socket, "tok-a");

    const createForm = root.querySelector<HTMLFormElement>("[data-form='create']")!;
    const nameInput = createForm.querySelector<HTMLInputElement>("input[name='name']")!;
    const capacityInput = createForm.querySelector<HTMLInputElement>("input[name='maxPlayers']")!;
    nameInput.value = "Alice";
    capacityInput.value = "10";
    createForm.dispatchEvent(new Event("submit", { cancelable: true }));

    expect(emitted).toEqual([["room:create", { name: "Alice", token: "tok-a", maxPlayers: 10 }]]);

    fire("view", lobby("BIGR", 10));
    expect(getSavedRoom()?.code).toBe("BIGR");

    // If the room fills up with a capacity-specific message while reconnecting, fall back home.
    fire("error", { message: "Salle complète (10/10)" });
    expect(getSavedRoom()).toBeNull();
    expect(root.querySelectorAll("form")).toHaveLength(2);
    expect(root.querySelector("[role='alert']")?.textContent).toBe("Salle complète (10/10)");
  });
});
