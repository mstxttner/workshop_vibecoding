// Shared fixtures for the round acceptance tests.
// Fictional players only: Alice, Bruno, Chloe, Dario (ids p1..p4, seats 1..4).

import { expect, vi } from "vitest";
import type { LocationId } from "../../../src/shared/locations";
import type { PlayerId, PlayerView } from "../../../src/shared/protocol";
import {
  hide,
  hunt,
  startRound,
  viewFor,
  type Round,
  type RoundPlayer,
  type ViewContext,
} from "../../../src/server/round";

export const ALICE = "p1";
export const BRUNO = "p2";
export const CHLOE = "p3";
export const DARIO = "p4";
export const IDS: PlayerId[] = [ALICE, BRUNO, CHLOE, DARIO];

// Seat location: seat 1 well, seat 2 forge, seat 3 chapel, seat 4 mill.
export const SEAT_LOCATION: Record<PlayerId, LocationId> = {
  p1: "well",
  p2: "forge",
  p3: "chapel",
  p4: "mill",
};

export function makePlayers(): RoundPlayer[] {
  return [
    { id: ALICE, name: "Alice", seat: 1 },
    { id: BRUNO, name: "Bruno", seat: 2 },
    { id: CHLOE, name: "Chloe", seat: 3 },
    { id: DARIO, name: "Dario", seat: 4 },
  ];
}

// startRound makes players[Math.floor(random() * 4)] the werewolf.
export function pickIndex(index: number): () => number {
  return () => (index + 0.5) / 4;
}

export function allConnected(): Record<PlayerId, boolean> {
  return { p1: true, p2: true, p3: true, p4: true };
}

export function ctx(
  hostId: PlayerId = ALICE,
  connected: Record<PlayerId, boolean> = allConnected(),
): ViewContext {
  return { code: "KXQR", hostId, connected };
}

export function newRound(werewolfIndex: number): Round {
  return startRound(makePlayers(), pickIndex(werewolfIndex));
}

// Every player hides at the given spot, in seat order. Ends in the hunt.
export function playToHunt(
  werewolfIndex: number,
  spots: Record<PlayerId, LocationId>,
): Round {
  const round = newRound(werewolfIndex);
  for (const id of IDS) {
    expect(hide(round, id, spots[id])).toEqual({ ok: true });
  }
  expect(round.phase).toBe("hunt");
  return round;
}

// Hiding, then the werewolf kills `victimId`. Ends at the start of the day.
export function playToDay(
  werewolfIndex: number,
  spots: Record<PlayerId, LocationId>,
  victimId: PlayerId,
): Round {
  const round = playToHunt(werewolfIndex, spots);
  expect(hunt(round, IDS[werewolfIndex], victimId)).toEqual({ ok: true });
  expect(round.phase).toBe("day");
  vi.setSystemTime(Date.now() + 60_000);
  return round;
}

// What each browser actually receives: the serialized view.
export function sentViews(round: Round, context: ViewContext = ctx()) {
  const result: Record<PlayerId, { view: PlayerView; json: string }> = {};
  for (const id of IDS) {
    const view = viewFor(round, id, context);
    result[id] = { view, json: JSON.stringify(view) };
  }
  return result;
}

// Every key of a JSON value, as dotted paths ("players[].location").
export function keyPaths(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => keyPaths(item, `${prefix}[]`));
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return [path, ...keyPaths(child, path)];
    });
  }
  return [];
}

// The last segment of each key path ("players[].location" -> "location").
export function keyNames(value: unknown): string[] {
  return keyPaths(JSON.parse(JSON.stringify(value))).map(
    (path) => path.split(".").pop() as string,
  );
}

export function countOf(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}
