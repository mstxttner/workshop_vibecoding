import { describe, expect, expectTypeOf, it } from "vitest";
import {
  LOCATION_IDS,
  LOCATION_LABELS,
  isLocationId,
  locationForSeat,
} from "../../src/shared/locations";
import {
  MESSAGES,
  isRoomFullMessage,
  needPlayersMessage,
  roomFullMessage,
} from "../../src/shared/messages";
import {
  DEFAULT_MAX_PLAYERS,
  EVENTS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PHASES,
  isValidMaxPlayers,
} from "../../src/shared/protocol";
import type {
  ClientToServerEvents,
  DayView,
  HidingView,
  HuntView,
  LobbyView,
  PlayerView,
  PublicPlayer,
  ServerToClientEvents,
  VerdictView,
  You,
} from "../../src/shared/protocol";

describe("shared contract", () => {
  it("has the four night locations with French labels", () => {
    expect(LOCATION_IDS).toEqual(["well", "forge", "chapel", "mill"]);
    expect(LOCATION_IDS.map((id) => LOCATION_LABELS[id])).toEqual([
      "Puits",
      "Forge",
      "Chapelle",
      "Moulin",
    ]);
  });

  it("lists the phases of a round in order", () => {
    expect(PHASES).toEqual(["lobby", "hiding", "hunt", "day", "verdict"]);
  });

  it("uses the exact lobby refusal text from RULES.md", () => {
    expect(MESSAGES.roomFull).toBe("Salle complète (4/4)");
  });

  it("has one event name per client intention", () => {
    expect(Object.values(EVENTS.client).sort()).toEqual([
      "day:move",
      "day:vote",
      "host:skip",
      "night:hide",
      "night:hunt",
      "room:create",
      "room:join",
      "round:start",
    ]);
    expect(Object.values(EVENTS.server).sort()).toEqual(["error", "view"]);
  });

  it("keeps secrets out of the day view type", () => {
    // Before the verdict, nobody gets the role list or the vote details.
    expectTypeOf<DayView>().not.toHaveProperty("roles");
    expectTypeOf<DayView>().not.toHaveProperty("votes");
    expectTypeOf<VerdictView>().toHaveProperty("roles");
    expectTypeOf<PlayerView["phase"]>().toEqualTypeOf<(typeof PHASES)[number]>();
  });

  it("accepts only the four location ids from untrusted input", () => {
    for (const id of LOCATION_IDS) expect(isLocationId(id)).toBe(true);
    for (const bad of ["", "WELL", "square", null, undefined, 42, {}]) {
      expect(isLocationId(bad)).toBe(false);
    }
  });

  it("has a message for every refusal the rules need", () => {
    expect(MESSAGES.notWerewolf).toBe("Seul le loup-garou peut chasser.");
    expect(MESSAGES.alreadyInRoom).toBeTruthy();
    expect(MESSAGES.invalidRequest).toBeTruthy();
  });

  it("keeps secrets out of every view before the verdict (review remark 5)", () => {
    expectTypeOf<PublicPlayer>().not.toHaveProperty("role");
    expectTypeOf<PublicPlayer>().not.toHaveProperty("token");
    expectTypeOf<You>().not.toHaveProperty("token");
    type BeforeVerdict = LobbyView | HidingView | HuntView | DayView;
    expectTypeOf<BeforeVerdict>().not.toHaveProperty("roles");
    expectTypeOf<BeforeVerdict>().not.toHaveProperty("votes");
    expectTypeOf<BeforeVerdict>().not.toHaveProperty("nightLocations");
    expectTypeOf<LobbyView | HidingView | HuntView>().not.toHaveProperty("clues");
    expectTypeOf<VerdictView>().toHaveProperty("bodyLocation");
  });

  it("keeps the event names and the Socket.IO typings in sync", () => {
    type ClientNames = (typeof EVENTS.client)[keyof typeof EVENTS.client];
    type ServerNames = (typeof EVENTS.server)[keyof typeof EVENTS.server];
    expectTypeOf<keyof ClientToServerEvents>().toEqualTypeOf<ClientNames>();
    expectTypeOf<keyof ServerToClientEvents>().toEqualTypeOf<ServerNames>();
  });

  it("validates configurable lobby capacity between 4 and 32 with default 4", () => {
    expect(MIN_PLAYERS).toBe(4);
    expect(MAX_PLAYERS).toBe(32);
    expect(DEFAULT_MAX_PLAYERS).toBe(4);

    for (const valid of [4, 5, 16, 32]) {
      expect(isValidMaxPlayers(valid)).toBe(true);
    }
    for (const bad of [0, -4, 3, 33, 4.5, Number.NaN, Number.POSITIVE_INFINITY, "8", null, undefined, {}]) {
      expect(isValidMaxPlayers(bad)).toBe(false);
    }
  });

  it("formats capacity-specific French messages while preserving default 4", () => {
    expect(roomFullMessage(4)).toBe("Salle complète (4/4)");
    expect(roomFullMessage(4)).toBe(MESSAGES.roomFull);
    expect(roomFullMessage(6)).toBe("Salle complète (6/6)");
    expect(roomFullMessage(32)).toBe("Salle complète (32/32)");

    expect(isRoomFullMessage("Salle complète (4/4)")).toBe(true);
    expect(isRoomFullMessage("Salle complète (32/32)")).toBe(true);
    expect(isRoomFullMessage(MESSAGES.roomNotFound)).toBe(false);

    expect(needPlayersMessage(4)).toBe(MESSAGES.needFourPlayers);
    expect(needPlayersMessage(8)).toBe("Il faut 8 joueurs pour lancer la partie.");
    expect(needPlayersMessage(32)).toBe("Il faut 32 joueurs pour lancer la partie.");
    expect(MESSAGES.invalidCapacity).toContain("4");
    expect(MESSAGES.invalidCapacity).toContain("32");
  });

  it("maps seats 1..32 evenly across the four village locations", () => {
    expect([1, 2, 3, 4].map(locationForSeat)).toEqual(["well", "forge", "chapel", "mill"]);
    expect([5, 6, 7, 8].map(locationForSeat)).toEqual(["well", "forge", "chapel", "mill"]);
    expect(locationForSeat(32)).toBe("mill");

    const counts: Record<string, number> = { well: 0, forge: 0, chapel: 0, mill: 0 };
    for (let seat = 1; seat <= 32; seat += 1) {
      counts[locationForSeat(seat)] += 1;
    }
    expect(counts).toEqual({ well: 8, forge: 8, chapel: 8, mill: 8 });
  });
});
