import { isLocationId, locationForSeat } from "../shared/locations";
import type { LocationId } from "../shared/locations";
import { MESSAGES } from "../shared/messages";
import type { Clues, Outcome, PlayerId, PlayerView, Role } from "../shared/protocol";

const DISCUSSION_MS = 60_000;

export interface RoundPlayer {
  id: PlayerId;
  name: string;
  seat: number;
}

export interface Round {
  phase: "hiding" | "hunt" | "day" | "verdict";
  players: RoundPlayer[];
  roles: Record<PlayerId, Role>;
  locations: Record<PlayerId, LocationId>;
  hidingSpots: Record<PlayerId, LocationId>;
  victimId: PlayerId | null;
  votes: Record<PlayerId, PlayerId | null>;
  voteOpensAt: number;
}

export type Result = { ok: true } | { ok: false; message: string };

export interface ViewContext {
  code: string;
  hostId: PlayerId;
  connected: Record<PlayerId, boolean>;
}

function seatLocation(player: RoundPlayer): LocationId {
  return locationForSeat(player.seat);
}

export function startRound(players: RoundPlayer[], random: () => number): Round {
  const werewolfId = players[Math.floor(random() * players.length)].id;
  const roles: Round["roles"] = {};
  const locations: Round["locations"] = {};
  for (const player of players) {
    roles[player.id] = player.id === werewolfId ? "werewolf" : "villager";
    locations[player.id] = seatLocation(player);
  }
  return {
    phase: "hiding",
    players,
    roles,
    locations,
    hidingSpots: {},
    victimId: null,
    votes: {},
    voteOpensAt: 0,
  };
}

function livingPlayers(round: Round): RoundPlayer[] {
  return round.players.filter((player) => player.id !== round.victimId);
}

function pendingPlayers(round: Round): RoundPlayer[] {
  switch (round.phase) {
    case "hiding":
      return round.players.filter(({ id }) => !Object.hasOwn(round.hidingSpots, id));
    case "hunt":
      return round.players.filter(({ id }) => round.roles[id] === "werewolf");
    case "day":
      return livingPlayers(round).filter(({ id }) => !Object.hasOwn(round.votes, id));
    case "verdict":
      return [];
  }
}

export function hide(round: Round, playerId: PlayerId, location: unknown): Result {
  if (round.phase !== "hiding") return { ok: false, message: MESSAGES.wrongPhase };
  if (!Object.hasOwn(round.roles, playerId)) return { ok: false, message: MESSAGES.notInRoom };
  if (Object.hasOwn(round.hidingSpots, playerId)) {
    return { ok: false, message: MESSAGES.alreadyDone };
  }
  if (!isLocationId(location)) return { ok: false, message: MESSAGES.unknownLocation };
  round.hidingSpots[playerId] = location;
  round.locations[playerId] = location;
  if (pendingPlayers(round).length === 0) round.phase = "hunt";
  return { ok: true };
}

function startDay(round: Round, victimId: PlayerId, now: number): void {
  round.victimId = victimId;
  for (const player of livingPlayers(round)) {
    round.locations[player.id] = seatLocation(player);
  }
  round.locations[victimId] = round.hidingSpots[victimId];
  round.voteOpensAt = now + DISCUSSION_MS;
  round.phase = "day";
}

function remainingDiscussionMs(round: Round, now: number): number {
  return Math.max(0, round.voteOpensAt - now);
}

export function hunt(
  round: Round, playerId: PlayerId, victimId: unknown, now = Date.now(),
): Result {
  if (round.phase !== "hunt") return { ok: false, message: MESSAGES.wrongPhase };
  if (!Object.hasOwn(round.roles, playerId)) return { ok: false, message: MESSAGES.notInRoom };
  if (round.roles[playerId] !== "werewolf") {
    return { ok: false, message: MESSAGES.notWerewolf };
  }
  if (typeof victimId !== "string" || round.roles[victimId] !== "villager") {
    return { ok: false, message: MESSAGES.invalidVictim };
  }
  startDay(round, victimId, now);
  return { ok: true };
}

export function move(round: Round, playerId: PlayerId, location: unknown): Result {
  if (round.phase !== "day") return { ok: false, message: MESSAGES.wrongPhase };
  if (!Object.hasOwn(round.roles, playerId)) return { ok: false, message: MESSAGES.notInRoom };
  if (playerId === round.victimId) return { ok: false, message: MESSAGES.deadCannotAct };
  if (!isLocationId(location)) return { ok: false, message: MESSAGES.unknownLocation };
  round.locations[playerId] = location;
  return { ok: true };
}

export function vote(
  round: Round, playerId: PlayerId, targetId: unknown, now = Date.now(),
): Result {
  if (round.phase !== "day") return { ok: false, message: MESSAGES.wrongPhase };
  if (!Object.hasOwn(round.roles, playerId)) return { ok: false, message: MESSAGES.notInRoom };
  if (playerId === round.victimId) return { ok: false, message: MESSAGES.deadCannotAct };
  if (Object.hasOwn(round.votes, playerId)) return { ok: false, message: MESSAGES.alreadyDone };
  if (
    typeof targetId !== "string" || !Object.hasOwn(round.roles, targetId) ||
    targetId === playerId || targetId === round.victimId
  ) {
    return { ok: false, message: MESSAGES.invalidVote };
  }
  if (remainingDiscussionMs(round, now) > 0) {
    return { ok: false, message: MESSAGES.discussionInProgress };
  }
  round.votes[playerId] = targetId;
  if (pendingPlayers(round).length === 0) round.phase = "verdict";
  return { ok: true };
}

export function canSkip(round: Round, connected: Record<PlayerId, boolean>): boolean {
  const pending = pendingPlayers(round);
  return pending.length > 0 && pending.every(({ id }) => connected[id] === false);
}

export function skip(
  round: Round,
  requesterId: PlayerId,
  hostId: PlayerId,
  connected: Record<PlayerId, boolean>,
  random: () => number,
  now = Date.now(),
): Result {
  if (requesterId !== hostId) return { ok: false, message: MESSAGES.notHost };
  if (round.phase === "verdict") return { ok: false, message: MESSAGES.wrongPhase };
  if (!canSkip(round, connected)) return { ok: false, message: MESSAGES.cannotSkip };

  if (round.phase === "hiding") {
    for (const { id } of pendingPlayers(round)) {
      round.hidingSpots[id] = round.locations[id];
    }
    round.phase = "hunt";
  } else if (round.phase === "hunt") {
    const villagers = round.players.filter(({ id }) => round.roles[id] === "villager");
    const victim = villagers[Math.floor(random() * villagers.length)];
    startDay(round, victim.id, now);
  } else {
    for (const { id } of pendingPlayers(round)) {
      round.votes[id] = null;
    }
    round.phase = "verdict";
  }
  return { ok: true };
}

export function cluesFor(round: Round, playerId: PlayerId): Clues | null {
  const { victimId, hidingSpots } = round;
  if (victimId === null || playerId === victimId) return null;

  const yourHidingSpot = hidingSpots[playerId];
  const sharedWith = round.players
    .filter(({ id }) => id !== playerId && hidingSpots[id] === yourHidingSpot)
    .map(({ id }) => id);
  const werewolf = round.players.find(({ id }) => round.roles[id] === "werewolf")!;
  const isVillager = round.roles[playerId] === "villager";
  const withVictim = hidingSpots[victimId] === yourHidingSpot;
  return {
    yourHidingSpot,
    sharedWith,
    sawLeave: isVillager && !withVictim && sharedWith.includes(werewolf.id) ? werewolf.id : null,
    witnessed: isVillager && withVictim ? werewolf.id : null,
  };
}

export function verdictOf(round: Round): { outcome: Outcome; eliminatedId: PlayerId | null } {
  const votes = Object.values(round.votes);
  const totals = round.players.map(({ id }) => ({
    id,
    count: votes.filter((targetId) => targetId === id).length,
  }));
  const highestCount = Math.max(...totals.map(({ count }) => count));
  const leaders = totals.filter(({ count }) => count === highestCount);
  if (highestCount === 0 || leaders.length !== 1) return { outcome: "draw", eliminatedId: null };
  const eliminatedId = leaders[0].id;
  const outcome = round.roles[eliminatedId] === "werewolf" ? "villagers" : "werewolf";
  return { outcome, eliminatedId };
}

function nightLocations(round: Round): { playerId: PlayerId; location: LocationId }[] {
  return round.players.map(({ id }) => ({ playerId: id, location: round.hidingSpots[id] }));
}

export function viewFor(round: Round, playerId: PlayerId, ctx: ViewContext, now = Date.now()): PlayerView {
  const night = round.phase === "hiding" || round.phase === "hunt";
  const base = {
    code: ctx.code,
    you: {
      id: playerId,
      role: round.roles[playerId],
      alive: playerId !== round.victimId,
      location: round.locations[playerId],
    },
    players: round.players.map(({ id, name, seat }) => ({
      id,
      name,
      seat,
      connected: ctx.connected[id] === true,
      alive: id !== round.victimId,
      isHost: id === ctx.hostId,
      location: !night || id === playerId ? round.locations[id] : null,
    })),
    canSkip: playerId === ctx.hostId && canSkip(round, ctx.connected),
  };

  if (round.phase === "hiding") {
    return {
      ...base,
      phase: "hiding",
      yourHidingSpot: round.hidingSpots[playerId] ?? null,
      hiddenCount: Object.keys(round.hidingSpots).length,
    };
  }
  if (round.phase === "hunt") {
    return {
      ...base,
      phase: "hunt",
      hidingSpots: base.you.role === "werewolf" ? nightLocations(round) : null,
    };
  }

  // The hunt sets the victim before the day or verdict view can be built.
  const victimId = round.victimId!;
  const bodyLocation = round.hidingSpots[victimId];
  if (round.phase === "day") {
    return {
      ...base,
      phase: "day",
      victimId,
      bodyLocation,
      clues: cluesFor(round, playerId),
      voteDelayMs: remainingDiscussionMs(round, now),
      votesCast: Object.values(round.votes).filter((targetId) => targetId !== null).length,
      votersTotal: livingPlayers(round).length,
      yourVote: round.votes[playerId] ?? null,
    };
  }

  return {
    ...base,
    phase: "verdict",
    ...verdictOf(round),
    victimId,
    bodyLocation,
    roles: round.players.map(({ id }) => ({ playerId: id, role: round.roles[id] })),
    nightLocations: nightLocations(round),
    votes: livingPlayers(round).map(({ id }) => ({ voterId: id, targetId: round.votes[id] })),
  };
}
