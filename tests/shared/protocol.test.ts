import { describe, expect, expectTypeOf, it } from "vitest";
import { LOCATION_IDS, LOCATION_LABELS, isLocationId } from "../../src/shared/locations";
import { MESSAGES } from "../../src/shared/messages";
import { EVENTS, PHASES } from "../../src/shared/protocol";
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
});
