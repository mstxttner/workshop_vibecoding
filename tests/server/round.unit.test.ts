import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canSkip,
  cluesFor,
  hide,
  hunt,
  move,
  skip,
  startRound,
  verdictOf,
  viewFor,
  vote,
} from "../../src/server/round";
import type { ViewContext } from "../../src/server/round";
import type { LocationId } from "../../src/shared/locations";
import { MESSAGES } from "../../src/shared/messages";

const players = [
  { id: "p1", name: "Alice", seat: 1 },
  { id: "p2", name: "Bruno", seat: 2 },
  { id: "p3", name: "Chloe", seat: 3 },
  { id: "p4", name: "Dario", seat: 4 },
];
const random = () => 0;
const context: ViewContext = {
  code: "KXQR",
  hostId: "p1",
  connected: { p1: true, p2: true, p3: true, p4: true },
};
const ok = { ok: true };

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

function refusal(message: string) {
  return { ok: false, message };
}

function startHunt(brunoSpot: LocationId = "well", aliceSpot: LocationId = "well") {
  const round = startRound(players, random);
  hide(round, "p1", aliceSpot);
  hide(round, "p2", brunoSpot);
  hide(round, "p3", "forge");
  hide(round, "p4", "chapel");
  return round;
}

function startDay() {
  const round = startHunt();
  hunt(round, "p1", "p3");
  vi.setSystemTime(Date.now() + 60_000);
  return round;
}

describe("night", () => {
  it("deals one role per seat and starts everyone at their seat location", () => {
    const round = startRound(players, () => 0.99);
    expect(round).toEqual({
      phase: "hiding",
      players,
      roles: { p1: "villager", p2: "villager", p3: "villager", p4: "werewolf" },
      locations: { p1: "well", p2: "forge", p3: "chapel", p4: "mill" },
      hidingSpots: {},
      victimId: null,
      votes: {},
      voteOpensAt: 0,
    });
  });

  it("keeps each hiding pick once and starts the hunt after the fourth pick", () => {
    const round = startRound(players, random);
    expect(hide(round, "p2", "square")).toEqual(refusal(MESSAGES.unknownLocation));
    expect(hide(round, "p2", "mill")).toEqual(ok);
    expect(hide(round, "p2", "well")).toEqual(refusal(MESSAGES.alreadyDone));
    expect(round.locations.p2).toBe("mill");
    expect(round.hidingSpots).toEqual({ p2: "mill" });
    expect(hide(round, "p1", "forge")).toEqual(ok);
    expect(hide(round, "p3", "chapel")).toEqual(ok);
    expect(round.phase).toBe("hiding");
    expect(hide(round, "p4", "well")).toEqual(ok);
    expect(round.phase).toBe("hunt");
    expect(hide(round, "p4", "mill")).toEqual(refusal(MESSAGES.wrongPhase));
  });

  it("does not accept moves, hiding picks or votes from outside the four seats", () => {
    const night = startRound(players, random);
    expect(hide(night, "p5", "well")).toEqual(refusal(MESSAGES.notInRoom));
    expect(night.hidingSpots).toEqual({});

    const day = startDay();
    expect(move(day, "p5", "well")).toEqual(refusal(MESSAGES.notInRoom));
    expect(vote(day, "p5", "p1")).toEqual(refusal(MESSAGES.notInRoom));
    expect(day.locations).not.toHaveProperty("p5");
    expect(day.votes).toEqual({});
  });

  it("refuses a hunt before hiding is done and accepts only the werewolf's choice of a villager", () => {
    expect(hunt(startRound(players, random), "p1", "p3")).toEqual(refusal(MESSAGES.wrongPhase));
    const round = startHunt();
    expect(hunt(round, "p2", "p3")).toEqual(refusal(MESSAGES.notWerewolf));
    for (const invalid of ["p1", "p5", "constructor", null, { id: "p3" }]) {
      expect(hunt(round, "p1", invalid)).toEqual(refusal(MESSAGES.invalidVictim));
    }
    expect(round.victimId).toBeNull();
    expect(round.phase).toBe("hunt");
    expect(hunt(round, "p1", "p3")).toEqual(ok);
    expect(round.phase).toBe("day");
    expect(round.victimId).toBe("p3");
    expect(round.locations).toEqual({ p1: "well", p2: "forge", p3: "forge", p4: "mill" });
    expect(hunt(round, "p1", "p4")).toEqual(refusal(MESSAGES.wrongPhase));
  });
});

describe("day and verdict", () => {
  it("opens voting one minute after dawn, independently of connected clients", () => {
    const round = startHunt();
    expect(hunt(round, "p1", "p3")).toEqual(ok);
    expect(vote(round, "p2", "p1")).toEqual(refusal(MESSAGES.discussionInProgress));
    expect(viewFor(round, "p2", context)).toMatchObject({ voteDelayMs: 60_000 });
    expect(move(round, "p2", "mill")).toEqual(ok);

    vi.setSystemTime(Date.now() + 59_999);
    expect(viewFor(round, "p2", context)).toMatchObject({ voteDelayMs: 1 });
    expect(vote(round, "p2", "p1").ok).toBe(false);
    expect(round.votes).toEqual({});

    vi.setSystemTime(Date.now() + 1);
    expect(viewFor(round, "p2", context)).toMatchObject({ voteDelayMs: 0 });
    expect(vote(round, "p2", "p1")).toEqual(ok);
  });

  it("allows only living players to move to known locations during the day", () => {
    expect(move(startHunt(), "p1", "chapel")).toEqual(refusal(MESSAGES.wrongPhase));
    const round = startDay();
    expect(move(round, "p3", "mill")).toEqual(refusal(MESSAGES.deadCannotAct));
    expect(move(round, "p2", {})).toEqual(refusal(MESSAGES.unknownLocation));
    expect(move(round, "p2", "chapel")).toEqual(ok);
    expect(round.locations).toEqual({ p1: "well", p2: "chapel", p3: "forge", p4: "mill" });
    expect(round.hidingSpots.p2).toBe("well");
  });

  it("rejects invalid votes and ends the day after one vote per survivor", () => {
    expect(vote(startHunt(), "p2", "p1")).toEqual(refusal(MESSAGES.wrongPhase));
    const round = startDay();
    expect(vote(round, "p3", "p1")).toEqual(refusal(MESSAGES.deadCannotAct));
    for (const invalid of ["p2", "p3", "p5", "constructor", 1, null]) {
      expect(vote(round, "p2", invalid)).toEqual(refusal(MESSAGES.invalidVote));
    }
    expect(round.votes).toEqual({});
    expect(vote(round, "p2", "p1")).toEqual(ok);
    expect(vote(round, "p2", "p4")).toEqual(refusal(MESSAGES.alreadyDone));
    expect(vote(round, "p1", "p2")).toEqual(ok);
    expect(round.phase).toBe("day");
    expect(vote(round, "p4", "p1")).toEqual(ok);
    expect(round.phase).toBe("verdict");
    expect(vote(round, "p4", "p2")).toEqual(refusal(MESSAGES.wrongPhase));
    expect(verdictOf(round)).toEqual({ outcome: "villagers", eliminatedId: "p1" });
  });

  it("gives the werewolf the win when a villager gets the most votes", () => {
    const round = startDay();
    vote(round, "p1", "p2");
    vote(round, "p2", "p1");
    vote(round, "p4", "p2");
    expect(verdictOf(round)).toEqual({ outcome: "werewolf", eliminatedId: "p2" });
  });

  it("draws when the three living players get one vote each", () => {
    const round = startDay();
    vote(round, "p1", "p2");
    vote(round, "p2", "p4");
    vote(round, "p4", "p1");
    expect(verdictOf(round)).toEqual({ outcome: "draw", eliminatedId: null });
  });
});

describe("host skip", () => {
  it("keeps missing players at their seat locations once all pending hiders disconnect", () => {
    const round = startRound(players, random);
    const connected = { p1: true, p2: false, p3: false, p4: true };
    hide(round, "p1", "chapel");
    expect(canSkip(round, connected)).toBe(false);
    expect(skip(round, "p1", "p1", connected, random)).toEqual(refusal(MESSAGES.cannotSkip));
    hide(round, "p4", "forge");
    expect(canSkip(round, connected)).toBe(true);
    expect(skip(round, "p4", "p1", connected, random)).toEqual(refusal(MESSAGES.notHost));
    expect(skip(round, "p1", "p1", connected, random)).toEqual(ok);
    expect(round.phase).toBe("hunt");
    expect(round.hidingSpots).toEqual({ p1: "chapel", p2: "forge", p3: "chapel", p4: "forge" });
  });

  it("requires explicit disconnection and gives only the host the skip control", () => {
    const round = startHunt();
    expect(canSkip(round, { p2: true })).toBe(false);
    const connected = { ...context.connected, p1: false };
    const ctx = { ...context, connected, hostId: "p2" };
    expect(viewFor(round, "p2", ctx).canSkip).toBe(true);
    expect(viewFor(round, "p3", ctx).canSkip).toBe(false);
  });

  it("skips the hunt only for a disconnected werewolf and picks a random villager", () => {
    const round = startHunt();
    const connected: ViewContext["connected"] = { ...context.connected, p2: false };
    expect(skip(round, "p4", "p4", connected, random)).toEqual(refusal(MESSAGES.cannotSkip));
    connected.p1 = false;
    expect(skip(round, "p4", "p4", connected, () => 0.99)).toEqual(ok);
    expect(round.phase).toBe("day");
    expect(round.victimId).toBe("p4");
    expect(round.locations).toEqual({ p1: "well", p2: "forge", p3: "chapel", p4: "chapel" });
  });

  it("records abstentions only for missing living voters and reveals a single real vote", () => {
    const round = startDay();
    const connected = { p1: true, p2: true, p3: true, p4: false };
    vote(round, "p1", "p2");
    expect(canSkip(round, connected)).toBe(false);
    connected.p2 = false;
    expect(skip(round, "p1", "p1", connected, random)).toEqual(ok);
    expect(round.phase).toBe("verdict");
    expect(round.votes).toEqual({ p1: "p2", p2: null, p4: null });
    expect(verdictOf(round)).toEqual({ outcome: "werewolf", eliminatedId: "p2" });
    expect(viewFor(round, "p4", context)).toMatchObject({
      votes: [
        { voterId: "p1", targetId: "p2" },
        { voterId: "p2", targetId: null },
        { voterId: "p4", targetId: null },
      ],
    });
    expect(canSkip(round, connected)).toBe(false);
    expect(skip(round, "p1", "p1", connected, random)).toEqual(refusal(MESSAGES.wrongPhase));
  });

  it("draws when every living player abstains", () => {
    const round = startDay();
    const connected = { p1: false, p2: false, p3: true, p4: false };
    expect(skip(round, "p3", "p3", connected, random)).toEqual(ok);
    expect(round.votes).toEqual({ p1: null, p2: null, p4: null });
    expect(verdictOf(round)).toEqual({ outcome: "draw", eliminatedId: null });
  });
});

describe("dawn clues", () => {
  it("matches the example from the rules and gives no clues to the body", () => {
    expect(cluesFor(startRound(players, random), "p2")).toBeNull();
    expect(cluesFor(startHunt(), "p2")).toBeNull();
    const round = startDay();
    expect(cluesFor(round, "p2")).toEqual({
      yourHidingSpot: "well",
      sharedWith: ["p1"],
      sawLeave: "p1",
      witnessed: null,
    });
    expect(cluesFor(round, "p4")).toEqual({
      yourHidingSpot: "chapel",
      sharedWith: [],
      sawLeave: null,
      witnessed: null,
    });
    expect(cluesFor(round, "p3")).toBeNull();
    expect(cluesFor(round, "p1")).toEqual({
      yourHidingSpot: "well",
      sharedWith: ["p2"],
      sawLeave: null,
      witnessed: null,
    });
  });

  it("gives a victim's hiding partner a witness clue, even if the werewolf never left", () => {
    const round = startHunt("forge", "forge");
    expect(hunt(round, "p1", "p3")).toEqual(ok);
    expect(cluesFor(round, "p2")).toEqual({
      yourHidingSpot: "forge",
      sharedWith: ["p1", "p3"],
      sawLeave: null,
      witnessed: "p1",
    });
    expect(cluesFor(round, "p1")).toEqual({
      yourHidingSpot: "forge",
      sharedWith: ["p2", "p3"],
      sawLeave: null,
      witnessed: null,
    });
  });
});

describe("per-player views", () => {
  it("keeps every villager's view free of role and vote leaks before the verdict", () => {
    const round = startRound(players, random);
    hide(round, "p2", "well");
    const hiding = viewFor(round, "p2", context);
    expect(hiding).toMatchObject({
      phase: "hiding",
      code: "KXQR",
      you: { id: "p2", role: "villager", alive: true, location: "well" },
      yourHidingSpot: "well",
      hiddenCount: 1,
    });

    function expectPrivateViews() {
      for (const id of ["p2", "p3", "p4"]) {
        const view = viewFor(round, id, context);
        expect(JSON.stringify(view)).not.toContain("werewolf");
        expect(view).not.toHaveProperty("roles");
        expect(view).not.toHaveProperty("nightLocations");
        expect(view).not.toHaveProperty("votes");
        if (view.phase === "hiding" || view.phase === "hunt") {
          expect(view.players.map((player) => player.location)).toEqual(
            players.map((player) => player.id === id ? round.locations[id] : null),
          );
          expect(view).not.toHaveProperty("clues");
        }
        if (view.phase === "hunt") expect(view.hidingSpots).toBeNull();
        if (view.phase === "day") expect(view.clues).toEqual(cluesFor(round, id));
      }
    }

    expectPrivateViews();
    hide(round, "p1", "well");
    hide(round, "p3", "forge");
    hide(round, "p4", "chapel");
    expect(round.phase).toBe("hunt");
    expectPrivateViews();
    hunt(round, "p1", "p3");
    vi.setSystemTime(Date.now() + 60_000);
    vote(round, "p1", "p4");
    vote(round, "p2", "p1");
    expect(round.phase).toBe("day");
    expectPrivateViews();
    expect(viewFor(round, "p2", context)).toMatchObject({
      victimId: "p3",
      bodyLocation: "forge",
      yourVote: "p1",
      votesCast: 2,
      votersTotal: 3,
    });
    expect(viewFor(round, "p3", context)).toMatchObject({
      you: { role: "villager", alive: false, location: "forge" },
      clues: null,
      yourVote: null,
    });
    expect(viewFor(round, "p4", context)).toMatchObject({ yourVote: null });
  });

  it("gives the werewolf every hiding spot in the hunt while positions stay private", () => {
    const round = startHunt();
    const view = viewFor(round, "p1", { ...context, connected: { ...context.connected, p4: false } });
    expect(view).toMatchObject({
      phase: "hunt",
      you: { role: "werewolf", location: "well" },
      hidingSpots: [
        { playerId: "p1", location: "well" },
        { playerId: "p2", location: "well" },
        { playerId: "p3", location: "forge" },
        { playerId: "p4", location: "chapel" },
      ],
    });
    expect(view.players).toEqual([
      { ...players[0], connected: true, alive: true, isHost: true, location: "well" },
      { ...players[1], connected: true, alive: true, isHost: false, location: null },
      { ...players[2], connected: true, alive: true, isHost: false, location: null },
      { ...players[3], connected: false, alive: true, isHost: false, location: null },
    ]);
  });

  it("reveals all roles, night locations and real votes to the victim at the verdict", () => {
    const round = startDay();
    move(round, "p2", "chapel");
    vote(round, "p1", "p2");
    vote(round, "p2", "p1");
    vote(round, "p4", "p1");
    const view = viewFor(round, "p3", context);
    expect(view).toMatchObject({
      phase: "verdict",
      outcome: "villagers",
      eliminatedId: "p1",
      victimId: "p3",
      bodyLocation: "forge",
      roles: [
        { playerId: "p1", role: "werewolf" },
        { playerId: "p2", role: "villager" },
        { playerId: "p3", role: "villager" },
        { playerId: "p4", role: "villager" },
      ],
      nightLocations: [
        { playerId: "p1", location: "well" },
        { playerId: "p2", location: "well" },
        { playerId: "p3", location: "forge" },
        { playerId: "p4", location: "chapel" },
      ],
      votes: [
        { voterId: "p1", targetId: "p2" },
        { voterId: "p2", targetId: "p1" },
        { voterId: "p4", targetId: "p1" },
      ],
    });
    expect(view.players.map((player) => player.location)).toEqual(["well", "chapel", "forge", "mill"]);
    expect(view.players.map((player) => player.alive)).toEqual([true, true, false, true]);
  });
});

describe("review of lot R (fresh review, Antigravity Claude Opus)", () => {
  it("picks a villager, never the werewolf, when the hunt is skipped", () => {
    const round = startHunt(); // random () => 0 made p1 the werewolf
    const connected = { p1: false, p2: true, p3: true, p4: true };
    expect(skip(round, "p2", "p2", connected, () => 0)).toEqual(ok);
    expect(round.victimId).toBe("p2"); // a naive pick among all four would be p1
  });

  it("shows seat positions, not hiding spots, in every day view (werewolf included)", () => {
    const round = startDay(); // Alice and Bruno at the well, Chloe killed at the forge, Dario at the chapel
    for (const id of ["p1", "p2", "p4"]) {
      const view = viewFor(round, id, context);
      expect(view.players.map((player) => player.location)).toEqual(["well", "forge", "forge", "mill"]);
      const json = JSON.stringify(view);
      for (const key of ["roles", "votes", "nightLocations", "voterId", "targetId", "hidingSpots"]) {
        expect(json).not.toContain(`"${key}"`);
      }
    }
    // Dario hid alone at the chapel: nobody else may learn it before the verdict.
    expect(JSON.stringify(viewFor(round, "p1", context))).not.toContain("chapel");
    expect(JSON.stringify(viewFor(round, "p2", context))).not.toContain("chapel");
  });

  it("checks the clues of the day view against hand-written values, not cluesFor", () => {
    const round = startDay();
    const bruno = viewFor(round, "p2", context);
    expect(bruno.phase === "day" && bruno.clues).toEqual({
      yourHidingSpot: "well",
      sharedWith: ["p1"],
      sawLeave: "p1",
      witnessed: null,
    });
  });

  it("answers alreadyDone before checking the new target or place", () => {
    const round = startDay();
    vote(round, "p2", "p1");
    expect(vote(round, "p2", "nobody")).toEqual(refusal(MESSAGES.alreadyDone));
    const night = startRound(players, random);
    hide(night, "p2", "well");
    expect(hide(night, "p2", "nowhere")).toEqual(refusal(MESSAGES.alreadyDone));
  });

  it("refuses a hunt from an unknown seat with notInRoom", () => {
    expect(hunt(startHunt(), "p9", "p2")).toEqual(refusal(MESSAGES.notInRoom));
  });

  it("refuses a skip during the verdict with wrongPhase", () => {
    const round = startDay();
    vote(round, "p1", "p2");
    vote(round, "p2", "p1");
    vote(round, "p4", "p1");
    expect(round.phase).toBe("verdict");
    expect(skip(round, "p1", "p1", context.connected, random)).toEqual(refusal(MESSAGES.wrongPhase));
  });

  it("always sends connected as a boolean", () => {
    const view = viewFor(startRound(players, random), "p1", { ...context, connected: { p1: true } });
    expect(view.players.map((player) => player.connected)).toEqual([true, false, false, false]);
  });
});

describe("configurable capacity rounds (up to 32 players)", () => {
  function makeManyPlayers(count: number) {
    return Array.from({ length: count }, (_, index) => ({
      id: `p${index + 1}`,
      name: `Joueur ${index + 1}`,
      seat: index + 1,
    }));
  }

  it("plays a 32-player round with shared spawn locations, 1 werewolf, 31 voters, and no leaks", () => {
    const many = makeManyPlayers(32);
    const connected = Object.fromEntries(many.map(({ id }) => [id, true]));
    const ctx32: ViewContext = { code: "BIGR", hostId: "p1", connected };
    const round = startRound(many, () => 0);

    // Exactly 1 werewolf and 31 villagers, every seat gets one of the 4 locations.
    expect(Object.values(round.roles).filter((role) => role === "werewolf")).toHaveLength(1);
    expect(Object.values(round.roles).filter((role) => role === "villager")).toHaveLength(31);
    expect(round.locations.p5).toBe("well");
    expect(round.locations.p6).toBe("forge");
    expect(round.locations.p7).toBe("chapel");
    expect(round.locations.p8).toBe("mill");
    expect(round.locations.p32).toBe("mill");

    // Hiding ends only after all 32 players pick.
    for (let i = 0; i < 31; i += 1) {
      expect(hide(round, many[i].id, i % 2 === 0 ? "well" : "forge")).toEqual(ok);
      expect(round.phase).toBe("hiding");
    }
    const beforeLast = viewFor(round, "p32", ctx32);
    expect(beforeLast.phase === "hiding" && beforeLast.hiddenCount).toBe(31);
    expect(hide(round, "p32", "chapel")).toEqual(ok);
    expect(round.phase).toBe("hunt");

    // Villagers still never see hidingSpots or werewolf role.
    const villagerHunt = viewFor(round, "p32", ctx32);
    expect(villagerHunt.phase === "hunt" && villagerHunt.hidingSpots).toBeNull();
    expect(JSON.stringify(villagerHunt)).not.toContain("werewolf");

    // Werewolf kills p32 at chapel.
    expect(hunt(round, "p1", "p32")).toEqual(ok);
    expect(round.phase).toBe("day");
    // Living players return to their shared seat locations; p5 returns to well, p30 returns to forge.
    expect(round.locations.p5).toBe("well");
    expect(round.locations.p30).toBe("forge");
    expect(round.locations.p32).toBe("chapel");

    const dayView = viewFor(round, "p5", ctx32);
    expect(dayView).toMatchObject({
      phase: "day",
      victimId: "p32",
      bodyLocation: "chapel",
      votesCast: 0,
      votersTotal: 31,
    });
    // p5 hid at well with werewolf p1 who killed at chapel -> p5 saw p1 leave.
    expect(dayView.phase === "day" && dayView.clues?.sawLeave).toBe("p1");

    vi.setSystemTime(Date.now() + 60_000);
    // All 31 living players vote for p1 (except p1 votes for p2).
    expect(vote(round, "p1", "p2")).toEqual(ok);
    for (let seat = 2; seat <= 30; seat += 1) {
      expect(vote(round, `p${seat}`, "p1")).toEqual(ok);
      expect(round.phase).toBe("day");
    }
    expect(vote(round, "p31", "p1")).toEqual(ok);
    expect(round.phase).toBe("verdict");

    const verdict = viewFor(round, "p32", ctx32);
    expect(verdict.phase).toBe("verdict");
    if (verdict.phase === "verdict") {
      expect(verdict.outcome).toBe("villagers");
      expect(verdict.eliminatedId).toBe("p1");
      expect(verdict.roles).toHaveLength(32);
      expect(verdict.nightLocations).toHaveLength(32);
      expect(verdict.votes).toHaveLength(31);
    }
  });
});
