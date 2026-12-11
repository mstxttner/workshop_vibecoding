// Acceptance tests for roadmap step 2 ("multiplayer round"), written from
// AGENTS.md, RULES.md and src/shared/ only, against the fixed API of
// src/server/round.ts. Each describe block is one "Done when" clause.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCATION_IDS, type LocationId } from "../../src/shared/locations";
import { MESSAGES } from "../../src/shared/messages";
import type {
  Clues,
  DayView,
  HidingView,
  HuntView,
  PlayerId,
  VerdictView,
} from "../../src/shared/protocol";
import {
  canSkip,
  cluesFor,
  hide,
  hunt,
  move,
  skip,
  verdictOf,
  viewFor,
  vote,
  type Round,
} from "../../src/server/round";
import {
  ALICE,
  BRUNO,
  CHLOE,
  DARIO,
  IDS,
  SEAT_LOCATION,
  allConnected,
  countOf,
  ctx,
  keyNames,
  keyPaths,
  newRound,
  playToDay,
  playToHunt,
  sentViews,
} from "./helpers/round-fixtures";

// RULES.md example: Alice (werewolf) and Bruno at the well, Chloe alone at
// the forge, Dario alone at the chapel. Alice kills Chloe.
const RULES_EXAMPLE: Record<PlayerId, LocationId> = {
  p1: "well",
  p2: "well",
  p3: "forge",
  p4: "chapel",
};

// Witness case: Alice (werewolf) alone at the mill, Bruno and Chloe at the
// chapel, Dario alone at the well. Alice kills Chloe at the chapel.
const WITNESS_CASE: Record<PlayerId, LocationId> = {
  p1: "mill",
  p2: "chapel",
  p3: "chapel",
  p4: "well",
};

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

const sorted = (ids: PlayerId[]) => [...ids].sort();

function expectClues(actual: Clues | null, expected: Clues) {
  expect(actual).not.toBeNull();
  const clues = actual as Clues;
  expect(clues.yourHidingSpot).toBe(expected.yourHidingSpot);
  // The contract does not fix the order of sharedWith: compare as a set.
  expect(sorted(clues.sharedWith)).toEqual(sorted(expected.sharedWith));
  expect(clues.sawLeave).toBe(expected.sawLeave);
  expect(clues.witnessed).toBe(expected.witnessed);
}

// Every location id that appears anywhere in a serialized view.
function locationsIn(json: string): LocationId[] {
  return LOCATION_IDS.filter((id) => json.includes(`"${id}"`));
}

const HIDDEN_KEYS = ["roles", "votes", "nightLocations", "voterId", "outcome", "eliminatedId"];

// Every key a view may carry before the verdict, straight from the contract
// types in src/shared/protocol.ts. Anything else is a potential leak (for
// example a werewolf id under a field name that never says "werewolf").
const BASE_KEYS = [
  "phase",
  "code",
  "canSkip",
  "you",
  "you.id",
  "you.role",
  "you.alive",
  "you.location",
  "players",
  "players[].id",
  "players[].name",
  "players[].seat",
  "players[].connected",
  "players[].alive",
  "players[].isHost",
  "players[].location",
];
const PHASE_KEYS: Record<string, string[]> = {
  hiding: ["yourHidingSpot", "hiddenCount"],
  hunt: ["hidingSpots", "hidingSpots[].playerId", "hidingSpots[].location"],
  day: [
    "victimId",
    "bodyLocation",
    "clues",
    "clues.yourHidingSpot",
    "clues.sharedWith",
    "clues.sawLeave",
    "clues.witnessed",
    "voteDelayMs",
    "votesCast",
    "votersTotal",
    "yourVote",
  ],
};

// The checks every view sent before the verdict must pass.
function expectNoHiddenInformation(round: Round) {
  const views = sentViews(round);
  for (const id of IDS) {
    const { view, json } = views[id];
    expect(view.phase).toBe(round.phase);
    expect(view.you.id).toBe(id);
    // Each browser only learns its own role.
    expect(view.you.role).toBe(round.roles[id]);
    if (round.roles[id] === "villager") {
      expect(json).not.toContain("werewolf");
    }
    // The only role in a view is your own.
    const paths = keyPaths(view);
    expect(paths.filter((path) => /(^|\.)role$/.test(path))).toEqual(["you.role"]);
    for (const key of HIDDEN_KEYS) {
      expect(keyNames(view)).not.toContain(key);
    }
    const allowed = [...BASE_KEYS, ...(PHASE_KEYS[round.phase] ?? [])];
    const unexpected = keyPaths(JSON.parse(json)).filter((path) => !allowed.includes(path));
    expect(unexpected).toEqual([]);
    // Nobody else's clues: at most one clue block, your own.
    const ownClues = round.phase === "day" ? cluesFor(round, id) : null;
    const expectedBlocks = ownClues === null ? 0 : 1;
    expect(countOf(json, '"sharedWith"')).toBe(expectedBlocks);
    expect(countOf(json, '"sawLeave"')).toBe(expectedBlocks);
    expect(countOf(json, '"witnessed"')).toBe(expectedBlocks);
    if (view.phase === "day") {
      expect(view.clues).toEqual(ownClues);
    }
  }
}

describe("Done when: a full round can be played to the verdict", () => {
  it("plays hiding, hunt, day and vote to a verdict that reveals everything", () => {
    const round = newRound(0);
    expect(round.phase).toBe("hiding");
    expect(round.roles).toEqual({ p1: "werewolf", p2: "villager", p3: "villager", p4: "villager" });
    expect(round.locations).toEqual(SEAT_LOCATION);
    expect(round.victimId).toBeNull();

    for (const id of IDS) {
      expect(hide(round, id, RULES_EXAMPLE[id])).toEqual({ ok: true });
    }
    expect(round.phase).toBe("hunt");
    expect(round.hidingSpots).toEqual(RULES_EXAMPLE);

    expect(hunt(round, ALICE, CHLOE)).toEqual({ ok: true });
    expect(round.phase).toBe("day");
    expect(round.victimId).toBe(CHLOE);
    expect(round.locations).toEqual({ p1: "well", p2: "forge", p3: "forge", p4: "mill" });

    expect(move(round, DARIO, "chapel")).toEqual({ ok: true });
    expect(round.locations[DARIO]).toBe("chapel");

    vi.setSystemTime(Date.now() + 60_000);
    expect(vote(round, BRUNO, ALICE)).toEqual({ ok: true });
    expect(vote(round, DARIO, ALICE)).toEqual({ ok: true });
    expect(round.phase).toBe("day");
    expect(vote(round, ALICE, BRUNO)).toEqual({ ok: true });
    expect(round.phase).toBe("verdict");
    expect(round.votes).toEqual({ p2: "p1", p4: "p1", p1: "p2" });
    expect(verdictOf(round)).toEqual({ outcome: "villagers", eliminatedId: ALICE });

    const views = sentViews(round);
    for (const id of IDS) {
      const view = views[id].view as VerdictView;
      expect(view.phase).toBe("verdict");
      expect(view.outcome).toBe("villagers");
      expect(view.eliminatedId).toBe(ALICE);
      expect(view.victimId).toBe(CHLOE);
      expect(view.bodyLocation).toBe("forge");
      const byPlayer = <T extends { playerId: PlayerId }>(list: T[]) =>
        [...list].sort((a, b) => a.playerId.localeCompare(b.playerId));
      expect(byPlayer(view.roles)).toEqual([
        { playerId: "p1", role: "werewolf" },
        { playerId: "p2", role: "villager" },
        { playerId: "p3", role: "villager" },
        { playerId: "p4", role: "villager" },
      ]);
      expect(byPlayer(view.nightLocations)).toEqual([
        { playerId: "p1", location: "well" },
        { playerId: "p2", location: "well" },
        { playerId: "p3", location: "forge" },
        { playerId: "p4", location: "chapel" },
      ]);
      expect([...view.votes].sort((a, b) => a.voterId.localeCompare(b.voterId))).toEqual([
        { voterId: "p1", targetId: "p2" },
        { voterId: "p2", targetId: "p1" },
        { voterId: "p4", targetId: "p1" },
      ]);
      // The voted-out werewolf stays alive; only the night victim is dead.
      expect(view.players.find((p) => p.id === ALICE)?.alive).toBe(true);
      expect(view.players.find((p) => p.id === CHLOE)?.alive).toBe(false);
    }
  });

  it("makes the werewolf win when a villager is the single most-voted player", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(vote(round, ALICE, BRUNO)).toEqual({ ok: true });
    expect(vote(round, DARIO, BRUNO)).toEqual({ ok: true });
    expect(vote(round, BRUNO, ALICE)).toEqual({ ok: true });
    expect(round.phase).toBe("verdict");
    expect(verdictOf(round)).toEqual({ outcome: "werewolf", eliminatedId: BRUNO });
  });

  it("refuses every action once the verdict is given (one round per room)", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    vote(round, BRUNO, ALICE);
    vote(round, DARIO, ALICE);
    vote(round, ALICE, BRUNO);
    expect(round.phase).toBe("verdict");
    expect(vote(round, BRUNO, DARIO)).toEqual({ ok: false, message: MESSAGES.wrongPhase });
    expect(hide(round, BRUNO, "mill")).toEqual({ ok: false, message: MESSAGES.wrongPhase });
    expect(hunt(round, ALICE, DARIO)).toEqual({ ok: false, message: MESSAGES.wrongPhase });
    expect(move(round, BRUNO, "mill")).toEqual({ ok: false, message: MESSAGES.wrongPhase });
    expect(round.votes).toEqual({ p2: "p1", p4: "p1", p1: "p2" });
  });
});

describe("Done when: no player receives another player's role or clues before the verdict", () => {
  it("never sends a role or a clue that is not yours, in every phase before the verdict", () => {
    const round = newRound(0);
    expectNoHiddenInformation(round); // hiding, nobody hid yet
    hide(round, BRUNO, RULES_EXAMPLE[BRUNO]);
    hide(round, ALICE, RULES_EXAMPLE[ALICE]);
    expectNoHiddenInformation(round); // hiding, half hid
    hide(round, CHLOE, RULES_EXAMPLE[CHLOE]);
    hide(round, DARIO, RULES_EXAMPLE[DARIO]);
    expect(round.phase).toBe("hunt");
    expectNoHiddenInformation(round); // hunt
    hunt(round, ALICE, CHLOE);
    expect(round.phase).toBe("day");
    expectNoHiddenInformation(round); // dawn
    move(round, BRUNO, "mill");
    vi.setSystemTime(Date.now() + 60_000);
    vote(round, BRUNO, ALICE);
    vote(round, ALICE, DARIO);
    expect(round.phase).toBe("day");
    expectNoHiddenInformation(round); // day, two votes cast
  });

  it("also holds when the werewolf is not the first player and a villager witnessed", () => {
    // Dario (werewolf) kills Alice at the forge, where Bruno saw it.
    const round = playToHunt(3, { p1: "forge", p2: "forge", p3: "mill", p4: "chapel" });
    expect(round.roles[DARIO]).toBe("werewolf");
    expectNoHiddenInformation(round);
    hunt(round, DARIO, ALICE);
    expectNoHiddenInformation(round);
    // Bruno's view names the werewolf by id only, never by role.
    const bruno = sentViews(round)[BRUNO].view as DayView;
    expect(bruno.clues?.witnessed).toBe(DARIO);
  });

  it("hides the hunt from the villagers: hidingSpots is null for them, complete for the werewolf", () => {
    const round = playToHunt(0, RULES_EXAMPLE);
    const views = sentViews(round);
    for (const id of [BRUNO, CHLOE, DARIO]) {
      const view = views[id].view as HuntView;
      expect(view.phase).toBe("hunt");
      expect(view.hidingSpots).toBeNull();
    }
    const wolf = views[ALICE].view as HuntView;
    expect(
      [...(wolf.hidingSpots ?? [])].sort((a, b) => a.playerId.localeCompare(b.playerId)),
    ).toEqual([
      { playerId: "p1", location: "well" },
      { playerId: "p2", location: "well" },
      { playerId: "p3", location: "forge" },
      { playerId: "p4", location: "chapel" },
    ]);
  });

  it("gives the dead victim no clues and no hidden information", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(cluesFor(round, CHLOE)).toBeNull();
    const { view, json } = sentViews(round)[CHLOE];
    const day = view as DayView;
    expect(day.clues).toBeNull();
    expect(day.you.alive).toBe(false);
    expect(day.you.role).toBe("villager");
    expect(day.victimId).toBe(CHLOE);
    expect(day.bodyLocation).toBe("forge");
    expect(json).not.toContain("werewolf");
    expect(countOf(json, '"sharedWith"')).toBe(0);
  });

  it("shows the vote count to everyone but never who voted for whom", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(vote(round, BRUNO, ALICE)).toEqual({ ok: true });
    const views = sentViews(round);
    for (const id of IDS) {
      const view = views[id].view as DayView;
      expect(view.votesCast).toBe(1);
      expect(view.votersTotal).toBe(3);
      expect(view.yourVote).toBe(id === BRUNO ? ALICE : null);
      expect(keyNames(view)).not.toContain("votes");
      expect(keyNames(view)).not.toContain("targetId");
    }
  });
});

describe("Done when: hiding spots never leak before the verdict", () => {
  it("shows nobody else's position during the night (players[].location is null for others)", () => {
    const round = newRound(0);
    hide(round, BRUNO, "mill");
    hide(round, DARIO, "forge");
    const views = sentViews(round);
    for (const id of IDS) {
      const view = views[id].view as HidingView;
      expect(view.phase).toBe("hiding");
      expect(view.hiddenCount).toBe(2);
      const own = round.hidingSpots[id] ?? SEAT_LOCATION[id];
      expect(view.you.location).toBe(own);
      expect(view.yourHidingSpot).toBe(round.hidingSpots[id] ?? null);
      for (const player of view.players) {
        expect(player.location).toBe(player.id === id ? own : null);
      }
      // No other location id appears anywhere in what this browser gets.
      expect(locationsIn(views[id].json)).toEqual([own]);
    }
  });

  it("keeps hiding spots secret during the hunt, werewolf included in players[]", () => {
    const round = playToHunt(0, { p1: "mill", p2: "chapel", p3: "well", p4: "forge" });
    const views = sentViews(round);
    for (const id of IDS) {
      const { view, json } = views[id];
      expect(view.you.location).toBe(round.hidingSpots[id]);
      for (const player of view.players) {
        expect(player.location).toBe(player.id === id ? round.hidingSpots[id] : null);
      }
      if (id !== ALICE) {
        expect(locationsIn(json)).toEqual([round.hidingSpots[id]]);
      }
    }
  });

  it("starts the day with every living player at their seat location, the body at the hiding spot", () => {
    // Every hiding spot differs from the seat location, so a leak is visible.
    const spots: Record<PlayerId, LocationId> = { p1: "mill", p2: "chapel", p3: "well", p4: "forge" };
    const round = playToDay(0, spots, DARIO);
    expect(round.locations).toEqual({ p1: "well", p2: "forge", p3: "chapel", p4: "forge" });
    const views = sentViews(round);
    for (const id of IDS) {
      const view = views[id].view as DayView;
      expect(view.bodyLocation).toBe("forge");
      expect(view.you.location).toBe(id === DARIO ? "forge" : SEAT_LOCATION[id]);
      expect(Object.fromEntries(view.players.map((p) => [p.id, p.location]))).toEqual({
        p1: "well",
        p2: "forge",
        p3: "chapel",
        p4: "forge",
      });
    }
  });

  it("shows day moves to everyone, without revealing the night", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(move(round, BRUNO, "chapel")).toEqual({ ok: true });
    const views = sentViews(round);
    for (const id of IDS) {
      const view = views[id].view as DayView;
      expect(view.players.find((p) => p.id === BRUNO)?.location).toBe("chapel");
      expect(view.players.find((p) => p.id === DARIO)?.location).toBe("mill");
    }
  });
});

describe("Done when: the dawn clues follow the rules (who was with you, who left, witnesses)", () => {
  it("RULES.md example: Bruno was with Alice and saw her leave, Dario was alone", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(round.locations[CHLOE]).toBe("forge");
    expectClues(cluesFor(round, BRUNO), {
      yourHidingSpot: "well",
      sharedWith: [ALICE],
      sawLeave: ALICE,
      witnessed: null,
    });
    expectClues(cluesFor(round, DARIO), {
      yourHidingSpot: "chapel",
      sharedWith: [],
      sawLeave: null,
      witnessed: null,
    });
    expectClues(cluesFor(round, ALICE), {
      yourHidingSpot: "well",
      sharedWith: [BRUNO],
      sawLeave: null,
      witnessed: null,
    });
    expect(cluesFor(round, CHLOE)).toBeNull();
    // The day view carries exactly these clues.
    const views = sentViews(round);
    expect((views[BRUNO].view as DayView).clues).toEqual(cluesFor(round, BRUNO));
    expect((views[DARIO].view as DayView).clues).toEqual(cluesFor(round, DARIO));
  });

  it("witness: a villager hidden at the victim's spot learns who the werewolf is", () => {
    const round = playToDay(0, WITNESS_CASE, CHLOE);
    expect(round.locations[CHLOE]).toBe("chapel");
    expectClues(cluesFor(round, BRUNO), {
      yourHidingSpot: "chapel",
      sharedWith: [CHLOE],
      sawLeave: null,
      witnessed: ALICE,
    });
    expectClues(cluesFor(round, DARIO), {
      yourHidingSpot: "well",
      sharedWith: [],
      sawLeave: null,
      witnessed: null,
    });
    expectClues(cluesFor(round, ALICE), {
      yourHidingSpot: "mill",
      sharedWith: [],
      sawLeave: null,
      witnessed: null,
    });
  });

  it("killing at the werewolf's own spot: the others there witnessed it, nobody saw a leave", () => {
    const round = playToDay(0, { p1: "well", p2: "well", p3: "well", p4: "well" }, CHLOE);
    expect(round.locations[CHLOE]).toBe("well");
    for (const id of [BRUNO, DARIO]) {
      expectClues(cluesFor(round, id), {
        yourHidingSpot: "well",
        sharedWith: IDS.filter((other) => other !== id),
        sawLeave: null,
        witnessed: ALICE,
      });
    }
    expectClues(cluesFor(round, ALICE), {
      yourHidingSpot: "well",
      sharedWith: [BRUNO, CHLOE, DARIO],
      sawLeave: null,
      witnessed: null,
    });
  });

  it("every villager at the werewolf's spot sees the leave, whoever the werewolf is", () => {
    // Bruno (werewolf), Alice and Chloe at the mill; Bruno kills Dario at the forge.
    const round = playToDay(1, { p1: "mill", p2: "mill", p3: "mill", p4: "forge" }, DARIO);
    expect(round.roles[BRUNO]).toBe("werewolf");
    expect(round.locations[DARIO]).toBe("forge");
    expectClues(cluesFor(round, ALICE), {
      yourHidingSpot: "mill",
      sharedWith: [BRUNO, CHLOE],
      sawLeave: BRUNO,
      witnessed: null,
    });
    expectClues(cluesFor(round, CHLOE), {
      yourHidingSpot: "mill",
      sharedWith: [ALICE, BRUNO],
      sawLeave: BRUNO,
      witnessed: null,
    });
    expectClues(cluesFor(round, BRUNO), {
      yourHidingSpot: "mill",
      sharedWith: [ALICE, CHLOE],
      sawLeave: null,
      witnessed: null,
    });
    expect(cluesFor(round, DARIO)).toBeNull();
  });
});

describe("Done when: a player cannot vote twice", () => {
  it("refuses a second vote, for another target or the same one, and keeps the first", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(vote(round, BRUNO, ALICE)).toEqual({ ok: true });
    expect(vote(round, BRUNO, DARIO)).toEqual({ ok: false, message: MESSAGES.alreadyDone });
    expect(vote(round, BRUNO, ALICE)).toEqual({ ok: false, message: MESSAGES.alreadyDone });
    expect(round.votes).toEqual({ p2: "p1" });
    expect(round.phase).toBe("day");
    const view = viewFor(round, BRUNO, ctx()) as DayView;
    expect(view.votesCast).toBe(1);
    expect(view.yourVote).toBe(ALICE);
  });

  it("refuses a self-vote, a vote for the dead or for an unknown player", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(vote(round, BRUNO, BRUNO)).toEqual({ ok: false, message: MESSAGES.invalidVote });
    expect(vote(round, BRUNO, CHLOE)).toEqual({ ok: false, message: MESSAGES.invalidVote });
    expect(vote(round, BRUNO, "p9")).toEqual({ ok: false, message: MESSAGES.invalidVote });
    expect(vote(round, BRUNO, 42)).toEqual({ ok: false, message: MESSAGES.invalidVote });
    expect(round.votes).toEqual({});
    // A refused vote does not use up the player's vote.
    expect(vote(round, BRUNO, DARIO)).toEqual({ ok: true });
  });

  it("refuses a vote before the day", () => {
    const round = playToHunt(0, RULES_EXAMPLE);
    expect(vote(round, BRUNO, ALICE)).toEqual({ ok: false, message: MESSAGES.wrongPhase });
    expect(round.votes).toEqual({});
  });
});

describe("Done when: the dead cannot vote", () => {
  it("refuses the victim's vote and ends the day after the three living votes", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(vote(round, CHLOE, ALICE)).toEqual({ ok: false, message: MESSAGES.deadCannotAct });
    expect(round.votes).toEqual({});
    expect((viewFor(round, DARIO, ctx()) as DayView).votesCast).toBe(0);
    vote(round, ALICE, BRUNO);
    vote(round, BRUNO, DARIO);
    expect(round.phase).toBe("day");
    vote(round, DARIO, BRUNO);
    expect(round.phase).toBe("verdict");
    expect(Object.keys(round.votes).sort()).toEqual(["p1", "p2", "p4"]);
    const verdict = viewFor(round, CHLOE, ctx()) as VerdictView;
    expect(verdict.votes.map((v) => v.voterId).sort()).toEqual(["p1", "p2", "p4"]);
  });

  it("refuses the victim's day move", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    expect(move(round, CHLOE, "mill")).toEqual({ ok: false, message: MESSAGES.deadCannotAct });
    expect(round.locations[CHLOE]).toBe("forge");
  });
});

describe("Done when: a tie gives a draw", () => {
  it("three-way tie (one vote each): draw, nobody eliminated", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    vote(round, BRUNO, ALICE);
    vote(round, DARIO, BRUNO);
    vote(round, ALICE, DARIO);
    expect(round.phase).toBe("verdict");
    expect(verdictOf(round)).toEqual({ outcome: "draw", eliminatedId: null });
    const view = viewFor(round, BRUNO, ctx()) as VerdictView;
    expect(view.outcome).toBe("draw");
    expect(view.eliminatedId).toBeNull();
  });

  it("tie for the maximum with an abstention after a skip: draw", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    vote(round, ALICE, BRUNO);
    vote(round, BRUNO, ALICE);
    const connected = { ...allConnected(), p4: false };
    expect(skip(round, ALICE, ALICE, connected, () => 0)).toEqual({ ok: true });
    expect(round.phase).toBe("verdict");
    expect(round.votes).toEqual({ p1: "p2", p2: "p1", p4: null });
    expect(verdictOf(round)).toEqual({ outcome: "draw", eliminatedId: null });
  });

  it("no vote at all (every voter skipped): draw", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    const connected = { p1: true, p2: false, p3: true, p4: false };
    // Alice (host) is connected and has not voted: no skip yet.
    expect(skip(round, ALICE, ALICE, connected, () => 0)).toEqual({ ok: false, message: MESSAGES.cannotSkip });
    // Every living voter drops out; Chloe (dead) is the connected host.
    const votersGone = { p1: false, p2: false, p3: true, p4: false };
    expect(skip(round, CHLOE, CHLOE, votersGone, () => 0)).toEqual({ ok: true });
    expect(round.phase).toBe("verdict");
    expect(round.votes).toEqual({ p1: null, p2: null, p4: null });
    expect(verdictOf(round)).toEqual({ outcome: "draw", eliminatedId: null });
  });

  it("a single most-voted player is still eliminated when someone abstained", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    vote(round, BRUNO, ALICE);
    vote(round, ALICE, BRUNO);
    vote(round, DARIO, ALICE);
    expect(verdictOf(round)).toEqual({ outcome: "villagers", eliminatedId: ALICE });
  });
});

describe("Done when: the host can only skip disconnected players", () => {
  it("hiding: refuses while a connected player has not hidden, then skips the disconnected one", () => {
    const round = newRound(0);
    hide(round, ALICE, "chapel");
    hide(round, BRUNO, "chapel");
    hide(round, CHLOE, "well");
    // Dario has not hidden and is connected.
    expect(canSkip(round, allConnected())).toBe(false);
    expect(skip(round, ALICE, ALICE, allConnected(), () => 0)).toEqual({
      ok: false,
      message: MESSAGES.cannotSkip,
    });
    expect(round.phase).toBe("hiding");
    expect((viewFor(round, ALICE, ctx()) as HidingView).canSkip).toBe(false);

    const connected = { ...allConnected(), p4: false };
    expect(canSkip(round, connected)).toBe(true);
    expect(viewFor(round, ALICE, ctx(ALICE, connected)).canSkip).toBe(true);
    expect(viewFor(round, BRUNO, ctx(ALICE, connected)).canSkip).toBe(false);
    expect(skip(round, BRUNO, ALICE, connected, () => 0)).toEqual({ ok: false, message: MESSAGES.notHost });
    expect(round.phase).toBe("hiding");

    expect(skip(round, ALICE, ALICE, connected, () => 0)).toEqual({ ok: true });
    expect(round.phase).toBe("hunt");
    // A skipped player stays at their current location: Dario's seat, the mill.
    expect(round.hidingSpots[DARIO]).toBe("mill");
  });

  it("hiding: a disconnected player who already hid does not unlock the skip", () => {
    const round = newRound(0);
    hide(round, ALICE, "well");
    hide(round, BRUNO, "well");
    hide(round, CHLOE, "forge");
    const connected = { ...allConnected(), p3: false };
    expect(canSkip(round, connected)).toBe(false);
    expect(skip(round, ALICE, ALICE, connected, () => 0)).toEqual({
      ok: false,
      message: MESSAGES.cannotSkip,
    });
  });

  it("hunt: a villager host cannot cut a connected werewolf's hunt short", () => {
    const round = playToHunt(0, RULES_EXAMPLE);
    // Bruno (villager) is the host; Chloe and Dario are disconnected.
    const connected = { p1: true, p2: true, p3: false, p4: false };
    expect(canSkip(round, connected)).toBe(false);
    expect(viewFor(round, BRUNO, ctx(BRUNO, connected)).canSkip).toBe(false);
    expect(skip(round, BRUNO, BRUNO, connected, () => 0)).toEqual({
      ok: false,
      message: MESSAGES.cannotSkip,
    });
    expect(round.phase).toBe("hunt");
    expect(round.victimId).toBeNull();
  });

  it("hunt: a disconnected werewolf is skipped and the server picks a villager victim", () => {
    const round = playToHunt(0, RULES_EXAMPLE);
    const connected = { ...allConnected(), p1: false };
    expect(canSkip(round, connected)).toBe(true);
    expect(skip(round, CHLOE, BRUNO, connected, () => 0)).toEqual({ ok: false, message: MESSAGES.notHost });
    expect(skip(round, BRUNO, BRUNO, connected, () => 0)).toEqual({ ok: true });
    expect(round.phase).toBe("day");
    expect([BRUNO, CHLOE, DARIO]).toContain(round.victimId);
    const victim = round.victimId as PlayerId;
    expect(round.locations[victim]).toBe(RULES_EXAMPLE[victim]);
  });

  it("day: the dead victim never blocks the skip, a connected voter does", () => {
    const round = playToDay(0, RULES_EXAMPLE, CHLOE);
    vote(round, ALICE, DARIO);
    vote(round, BRUNO, DARIO);
    // Chloe (dead) is connected, Dario has not voted and is connected.
    expect(canSkip(round, allConnected())).toBe(false);
    // Dario disconnects: only he still has to act.
    const connected = { ...allConnected(), p4: false };
    expect(canSkip(round, connected)).toBe(true);
    expect(viewFor(round, ALICE, ctx(ALICE, connected)).canSkip).toBe(true);
    expect(viewFor(round, CHLOE, ctx(ALICE, connected)).canSkip).toBe(false);
    expect(skip(round, ALICE, ALICE, connected, () => 0)).toEqual({ ok: true });
    expect(round.phase).toBe("verdict");
    expect(round.votes[DARIO]).toBeNull();
    expect(verdictOf(round)).toEqual({ outcome: "werewolf", eliminatedId: DARIO });
  });
});

describe("Night actions are validated by the server", () => {
  it("refuses an unknown location, a second hide and a hide out of phase", () => {
    const round = newRound(0);
    expect(hide(round, BRUNO, "tavern")).toEqual({ ok: false, message: MESSAGES.unknownLocation });
    expect(hide(round, BRUNO, 3)).toEqual({ ok: false, message: MESSAGES.unknownLocation });
    expect(round.hidingSpots[BRUNO]).toBeUndefined();
    expect(hide(round, BRUNO, "mill")).toEqual({ ok: true });
    expect(hide(round, BRUNO, "well")).toEqual({ ok: false, message: MESSAGES.alreadyDone });
    expect(round.hidingSpots[BRUNO]).toBe("mill");
    expect(round.locations[BRUNO]).toBe("mill");
    expect(hunt(round, ALICE, BRUNO)).toEqual({ ok: false, message: MESSAGES.wrongPhase });
    expect(move(round, BRUNO, "forge")).toEqual({ ok: false, message: MESSAGES.wrongPhase });
  });

  it("only the werewolf hunts, and only a villager", () => {
    const round = playToHunt(0, RULES_EXAMPLE);
    expect(hunt(round, BRUNO, CHLOE)).toEqual({ ok: false, message: MESSAGES.notWerewolf });
    expect(hunt(round, ALICE, ALICE)).toEqual({ ok: false, message: MESSAGES.invalidVictim });
    expect(hunt(round, ALICE, "p9")).toEqual({ ok: false, message: MESSAGES.invalidVictim });
    expect(hunt(round, ALICE, null)).toEqual({ ok: false, message: MESSAGES.invalidVictim });
    expect(round.phase).toBe("hunt");
    expect(round.victimId).toBeNull();
    expect(hide(round, BRUNO, "mill")).toEqual({ ok: false, message: MESSAGES.wrongPhase });
    expect(hunt(round, ALICE, DARIO)).toEqual({ ok: true });
    expect(hunt(round, ALICE, BRUNO)).toEqual({ ok: false, message: MESSAGES.wrongPhase });
    expect(round.victimId).toBe(DARIO);
  });
});
