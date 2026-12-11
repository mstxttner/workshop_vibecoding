// The network contract between the server and the browsers.
//
// Rules of thumb (see RULES.md):
// - a browser only sends intentions (the client events below);
// - the server answers with one message only: `view`, the full state THIS
//   player is allowed to see, rebuilt and sent again after every change;
// - anything hidden (roles, hiding spots, clues, who voted for whom) is
//   absent from the view types until the verdict, not just left empty.

import type { LocationId } from "./locations";

export const PHASES = ["lobby", "hiding", "hunt", "day", "verdict"] as const;
export type Phase = (typeof PHASES)[number];

export type Role = "werewolf" | "villager";

// Players are identified by their seat: "p1" to "p4".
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
  seat: number; // 1 to 4
  connected: boolean;
  alive: boolean;
  isHost: boolean;
  // Where the character stands. null when this player may not see it
  // (everyone except yourself during the night).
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
  canStart: boolean; // host only, four players present
}

export interface HidingView extends BaseView {
  phase: "hiding";
  yourHidingSpot: LocationId | null; // null until you pick
  hiddenCount: number; // how many players have picked
}

export interface HuntView extends BaseView {
  phase: "hunt";
  // Only the werewolf gets the hiding spots; villagers and the dead get null.
  hidingSpots: { playerId: PlayerId; location: LocationId }[] | null;
}

// Private clues of one surviving player (RULES.md, "Dawn: the clues").
export interface Clues {
  yourHidingSpot: LocationId;
  sharedWith: PlayerId[]; // others at your location when night fell
  sawLeave: PlayerId | null; // the werewolf, if you saw them leave
  witnessed: PlayerId | null; // the werewolf, if you saw the murder
}

export interface DayView extends BaseView {
  phase: "day";
  victimId: PlayerId;
  bodyLocation: LocationId;
  clues: Clues | null; // null for the dead player
  votesCast: number;
  votersTotal: number;
  yourVote: PlayerId | null;
}

export type Outcome = "villagers" | "werewolf" | "draw";

export interface VerdictView extends BaseView {
  phase: "verdict";
  outcome: Outcome;
  eliminatedId: PlayerId | null; // null on a draw
  victimId: PlayerId;
  roles: { playerId: PlayerId; role: Role }[];
  nightLocations: { playerId: PlayerId; location: LocationId }[];
  votes: { voterId: PlayerId; targetId: PlayerId | null }[]; // null = abstention
}

export type PlayerView = LobbyView | HidingView | HuntView | DayView | VerdictView;

// ---------- Socket.IO event typing ----------

export interface CreateRoomPayload {
  name: string;
  token: string; // random per browser tab, never shown to other players
}

export interface JoinRoomPayload {
  code: string;
  name: string;
  token: string; // same token as before = resume your seat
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
