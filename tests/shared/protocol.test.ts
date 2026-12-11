import { describe, expect, expectTypeOf, it } from "vitest";
import { LOCATION_IDS, LOCATION_LABELS } from "../../src/shared/locations";
import { MESSAGES } from "../../src/shared/messages";
import { EVENTS, PHASES } from "../../src/shared/protocol";
import type { PlayerView, VerdictView, DayView } from "../../src/shared/protocol";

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
});
