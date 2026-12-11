import { locationForSeat } from "../shared/locations";
import { MESSAGES, roomFullMessage } from "../shared/messages";
import { DEFAULT_MAX_PLAYERS, isValidMaxPlayers } from "../shared/protocol";
import type { LobbyView, PlayerId } from "../shared/protocol";
import type { Round } from "./round";

interface Seat {
  id: PlayerId;
  seat: number;
  name: string;
  token: string;
  connected: boolean;
}

export interface Room {
  code: string;
  maxPlayers: number;
  hostId: PlayerId | null;
  readonly phase: "lobby" | Round["phase"];
  round: Round | null;
  seats: Seat[];
}

type JoinResult = { ok: true; playerId: PlayerId } | { ok: false; message: string };

const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_LENGTH = 4;
export const ROOM_CODE_LIMIT = CODE_LETTERS.length ** CODE_LENGTH;

export function isValidName(name: unknown): name is string {
  if (typeof name !== "string") {
    return false;
  }
  const length = name.trim().length;
  return length >= 1 && length <= 16;
}

function makeSeat(seat: number, name: string, token: string): Seat {
  return { id: `p${seat}`, seat, name: name.trim(), token, connected: true };
}

export function createRoom(
  code: string,
  name: string,
  token: string,
  maxPlayers: number = DEFAULT_MAX_PLAYERS,
): Room {
  if (!isValidMaxPlayers(maxPlayers)) {
    throw new Error("Invalid room capacity.");
  }
  const host = makeSeat(1, name, token);
  return {
    code,
    maxPlayers,
    hostId: host.id,
    round: null,
    seats: [host],
    get phase() {
      return this.round?.phase ?? "lobby";
    },
  };
}

export function joinRoom(room: Room, name: string, token: string): JoinResult {
  const returning = room.seats.find((seat) => seat.token === token);
  if (returning) {
    returning.connected = true;
    room.hostId ??= returning.id;
    return { ok: true, playerId: returning.id };
  }
  if (room.round) {
    return { ok: false, message: roomFullMessage(room.maxPlayers) };
  }
  if (!isValidName(name)) {
    return { ok: false, message: MESSAGES.nameRequired };
  }

  let freeSeat: number | undefined;
  for (let number = 1; number <= room.maxPlayers; number += 1) {
    if (!room.seats.some((seat) => seat.seat === number)) {
      freeSeat = number;
      break;
    }
  }
  if (freeSeat === undefined) {
    return { ok: false, message: roomFullMessage(room.maxPlayers) };
  }

  const seat = makeSeat(freeSeat, name, token);
  room.seats.push(seat);
  room.seats.sort((left, right) => left.seat - right.seat);
  room.hostId ??= seat.id;
  return { ok: true, playerId: seat.id };
}

export function leaveRoom(room: Room, playerId: PlayerId): void {
  room.seats = room.seats.filter((seat) => seat.id !== playerId);
  if (room.hostId === playerId) {
    room.hostId = room.seats[0]?.id ?? null;
  }
}

export function disconnectRoundSeat(room: Room, playerId: PlayerId): void {
  const seat = room.seats.find(({ id }) => id === playerId);
  if (!seat) return;

  seat.connected = false;
  if (playerId === room.hostId) {
    const next = room.seats.find((other) => other.connected && other.seat > seat.seat);
    room.hostId = (next ?? room.seats.find((other) => other.connected))?.id ?? null;
  }
}

export function lobbyView(room: Room, playerId: PlayerId): LobbyView {
  const you = room.seats.find((seat) => seat.id === playerId);
  if (!you) {
    throw new Error("Cannot build a lobby view for an empty seat.");
  }

  return {
    code: room.code,
    phase: "lobby",
    maxPlayers: room.maxPlayers,
    you: { id: you.id, role: null, alive: true, location: locationForSeat(you.seat) },
    players: room.seats.map((seat) => ({
      id: seat.id,
      seat: seat.seat,
      name: seat.name,
      connected: seat.connected,
      alive: true,
      isHost: seat.id === room.hostId,
      location: locationForSeat(seat.seat),
    })),
    canStart: you.id === room.hostId && room.seats.length === room.maxPlayers,
    canSkip: false,
  };
}

function codeAt(index: number): string {
  let code = "";
  for (let letter = 0; letter < CODE_LENGTH; letter += 1) {
    code = CODE_LETTERS[index % CODE_LETTERS.length] + code;
    index = Math.floor(index / CODE_LETTERS.length);
  }
  return code;
}

export function makeRoomCode(random: () => number, taken: Set<string>): string {
  let index = 0;
  for (let letter = 0; letter < CODE_LENGTH; letter += 1) {
    index = index * CODE_LETTERS.length + Math.floor(random() * CODE_LETTERS.length);
  }

  for (let attempt = 0; attempt < ROOM_CODE_LIMIT; attempt += 1) {
    const code = codeAt(index);
    if (!taken.has(code)) {
      return code;
    }
    index = (index + 1) % ROOM_CODE_LIMIT;
  }
  throw new Error("All room codes are in use.");
}
