import { describe, expect, it } from "vitest";
import { actionForLocationClick } from "../../src/client/scene-actions";
import type {
  DayView,
  HidingView,
  HuntView,
  LobbyView,
  PublicPlayer,
  VerdictView,
} from "../../src/shared/protocol";

function makePlayers(): PublicPlayer[] {
  return [
    { id: "p1", name: "Alice", seat: 1, connected: true, alive: true, isHost: true, location: "well" },
    { id: "p2", name: "Bruno", seat: 2, connected: true, alive: true, isHost: false, location: "forge" },
    { id: "p3", name: "Chloe", seat: 3, connected: true, alive: true, isHost: false, location: "chapel" },
    { id: "p4", name: "Dario", seat: 4, connected: true, alive: true, isHost: false, location: "mill" },
  ];
}

function lobbyView(): LobbyView {
  return {
    phase: "lobby",
    code: "KXQR",
    maxPlayers: 4,
    you: { id: "p1", role: null, alive: true, location: "well" },
    players: makePlayers(),
    canSkip: false,
    canStart: true,
  };
}

function hidingView(overrides: Partial<HidingView> = {}): HidingView {
  return {
    phase: "hiding",
    code: "KXQR",
    you: { id: "p1", role: "villager", alive: true, location: "well" },
    players: makePlayers(),
    canSkip: false,
    yourHidingSpot: null,
    hiddenCount: 0,
    ...overrides,
  };
}

function huntView(overrides: Partial<HuntView> = {}): HuntView {
  return {
    phase: "hunt",
    code: "KXQR",
    you: { id: "p1", role: "werewolf", alive: true, location: "well" },
    players: makePlayers(),
    canSkip: false,
    hidingSpots: [
      { playerId: "p1", location: "well" },
      { playerId: "p2", location: "forge" },
      { playerId: "p3", location: "chapel" },
      { playerId: "p4", location: "mill" },
    ],
    ...overrides,
  };
}

function dayView(overrides: Partial<DayView> = {}): DayView {
  const players = makePlayers();
  players[2]!.alive = false;
  return {
    phase: "day",
    code: "KXQR",
    you: { id: "p1", role: "villager", alive: true, location: "well" },
    players,
    canSkip: false,
    victimId: "p3",
    bodyLocation: "chapel",
    clues: { yourHidingSpot: "well", sharedWith: [], sawLeave: null, witnessed: null },
    voteDelayMs: 0,
    votesCast: 0,
    votersTotal: 3,
    yourVote: null,
    ...overrides,
  };
}

function verdictView(): VerdictView {
  const players = makePlayers();
  players[2]!.alive = false;
  return {
    phase: "verdict",
    code: "KXQR",
    you: { id: "p1", role: "villager", alive: true, location: "well" },
    players,
    canSkip: false,
    outcome: "villagers",
    eliminatedId: "p2",
    victimId: "p3",
    bodyLocation: "chapel",
    roles: [
      { playerId: "p1", role: "villager" },
      { playerId: "p2", role: "werewolf" },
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
      { voterId: "p1", targetId: "p2" },
      { voterId: "p2", targetId: "p1" },
      { voterId: "p4", targetId: "p2" },
    ],
  };
}

describe("actionForLocationClick", () => {
  it("emits night:hide during hiding when the player has not picked yet", () => {
    expect(actionForLocationClick(hidingView({ yourHidingSpot: null }), "forge")).toEqual({
      event: "night:hide",
      payload: { location: "forge" },
    });
  });

  it("does nothing during hiding once the player already picked a location", () => {
    expect(actionForLocationClick(hidingView({ yourHidingSpot: "well" }), "forge")).toBeNull();
  });

  it("emits day:move during day for a living player", () => {
    expect(actionForLocationClick(dayView(), "mill")).toEqual({
      event: "day:move",
      payload: { location: "mill" },
    });
  });

  it("still allows a living player to move during day after casting their vote", () => {
    expect(actionForLocationClick(dayView({ yourVote: "p2", votesCast: 1 }), "chapel")).toEqual({
      event: "day:move",
      payload: { location: "chapel" },
    });
  });

  it("does nothing during day for the dead player", () => {
    const deadView = dayView({
      you: { id: "p3", role: "villager", alive: false, location: "chapel" },
      clues: null,
    });
    expect(actionForLocationClick(deadView, "well")).toBeNull();
  });

  it("does nothing during lobby, hunt, or verdict", () => {
    expect(actionForLocationClick(lobbyView(), "well")).toBeNull();
    expect(actionForLocationClick(huntView(), "forge")).toBeNull();
    expect(
      actionForLocationClick(
        huntView({ you: { id: "p2", role: "villager", alive: true, location: "forge" }, hidingSpots: null }),
        "forge",
      ),
    ).toBeNull();
    expect(actionForLocationClick(verdictView(), "mill")).toBeNull();
  });
});
