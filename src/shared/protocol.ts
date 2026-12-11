// The network contract between the server and the browsers.
//
// Rules of thumb (see RULES.md):
// - a browser only sends intentions (the client events below);
// - the server answers with one message only: `view`, the full state THIS
//   player is allowed to see, rebuilt and sent again after every change;
// - anything hidden (roles, other hiding spots, other clues, who voted for
//   whom) is absent from the view types until the verdict; the only
//   exception is HuntView.hidingSpots, typed but null for villagers.
// - "day" covers both the dawn (body and private clues) and the vote:
//   nothing in the rules ends the dawn on its own.

import type { LocationId } from "./locations";

export const PHASES = ["lobby", "hiding", "hunt", "day", "verdict"] as const;
export type Phase = (typeof PHASES)[number];

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 32;
export const DEFAULT_MAX_PLAYERS = 4;

export function isValidMaxPlayers(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_PLAYERS &&
    value <= MAX_PLAYERS
  );
}

export type Role = "werewolf" | "villager";

// Players are identified by their seat: "p1" to "p32".
export type PlayerId = string;

export const EVENTS = {
  client: {
    createRoom: "room:create",
    joinRoom: "room:join",
    startRound: "round:start",
    hide: "night:hide",
    hunt: "night:hunt",
    move: "day:move",
    vote: "day:vote",
    skip: "host:skip",
  },
  server: {
    view: "view",
    error: "error",
  },
} as const;

// ---------- What every player can see about the others ----------

export interface PublicPlayer {
  id: PlayerId;
  name: string;
  seat: number; // 1 to maxPlayers (4 to 32)
  connected: boolean;
  alive: boolean;
  isHost: boolean;
  // Where the character stands:
  // - lobby: the seat's starting location (seat 1 well, seat 2 forge...);
  // - hiding and hunt: null for everyone except yourself, werewolf
  //   included (the werewolf reads HuntView.hidingSpots instead);
  // - day: living players start back at their seat location (never at
  //   their hiding spot, which stays secret), then move; the victim lies
  //   at bodyLocation;
  // - verdict: same as the end of the day.
  location: LocationId | null;
}

// What a player knows about themself.
export interface You {
  id: PlayerId;
  // null in the lobby, before roles are dealt.
  role: Role | null;
  alive: boolean;
  location: LocationId;
}

interface BaseView {
  code: string; // room code, e.g. "KXQR"
  you: You;
  players: PublicPlayer[];
  // true when this player is the host AND the server would accept a skip now.
  canSkip: boolean;
}

// ---------- One view per phase ----------

export interface LobbyView extends BaseView {
  phase: "lobby";
  maxPlayers: number; // configured room capacity (4 to 32)
  canStart: boolean; // host only, all maxPlayers seats filled
}

export interface HidingView extends BaseView {
  phase: "hiding";
  // null until you pick. The pick is final (MESSAGES.alreadyDone on a second
  // try) and you.location moves to it at once.
  yourHidingSpot: LocationId | null;
  hiddenCount: number; // how many players have picked
}

export interface HuntView extends BaseView {
  phase: "hunt";
  // Only the werewolf gets the hiding spots; villagers get null.
  // Nobody is dead yet during the hunt.
  hidingSpots: { playerId: PlayerId; location: LocationId }[] | null;
}

// Private clues of one surviving player (RULES.md, "Dawn: the clues").
// For the werewolf, sawLeave and witnessed are always null.
export interface Clues {
  yourHidingSpot: LocationId;
  // Everyone else at your location when night fell, the victim included.
  sharedWith: PlayerId[];
  sawLeave: PlayerId | null; // the werewolf, if you saw them leave
  witnessed: PlayerId | null; // the werewolf, if you saw the murder
}

export interface DayView extends BaseView {
  phase: "day";
  victimId: PlayerId;
  bodyLocation: LocationId;
  clues: Clues | null; // null for the dead player
  voteDelayMs: number; // remaining discussion time on the server
  votesCast: number;
  votersTotal: number; // living players (maxPlayers - 1)
  yourVote: PlayerId | null;
}

export type Outcome = "villagers" | "werewolf" | "draw";

export interface VerdictView extends BaseView {
  phase: "verdict";
  outcome: Outcome;
  // The voted-out player. Their PublicPlayer.alive stays true: only the
  // night victim is dead. null on a draw.
  eliminatedId: PlayerId | null;
  victimId: PlayerId;
  bodyLocation: LocationId;
  roles: { playerId: PlayerId; role: Role }[];
  nightLocations: { playerId: PlayerId; location: LocationId }[];
  // One entry per living voter, never for the victim. null = abstention.
  votes: { voterId: PlayerId; targetId: PlayerId | null }[];
}

export type PlayerView = LobbyView | HidingView | HuntView | DayView | VerdictView;

// ---------- Socket.IO event typing ----------

export interface CreateRoomPayload {
  name: string;
  token: string; // random per browser tab, never shown to other players
  // Desired room capacity (integer 4 to 32); defaults to 4 when omitted.
  maxPlayers?: number;
}

export interface JoinRoomPayload {
  code: string;
  name: string;
  // Same token as a seat in this room = resume that seat: name is ignored,
  // and a socket still attached to that seat is replaced by the new one.
  token: string;
}

export interface ClientToServerEvents {
  "room:create": (payload: CreateRoomPayload) => void;
  "room:join": (payload: JoinRoomPayload) => void;
  "round:start": () => void;
  "night:hide": (payload: { location: LocationId }) => void;
  "night:hunt": (payload: { victimId: PlayerId }) => void;
  "day:move": (payload: { location: LocationId }) => void;
  "day:vote": (payload: { targetId: PlayerId }) => void;
  "host:skip": () => void;
}

export interface ServerToClientEvents {
  view: (view: PlayerView) => void;
  error: (payload: { message: string }) => void;
}
