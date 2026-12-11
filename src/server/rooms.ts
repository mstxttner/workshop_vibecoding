import { LOCATION_IDS } from "../shared/locations";
import { MESSAGES } from "../shared/messages";
import type { LobbyView, PlayerId } from "../shared/protocol";
import type { Round } from "./round";

const SEAT_NUMBERS = [1, 2, 3, 4] as const;
type SeatNumber = (typeof SEAT_NUMBERS)[number];

interface Seat {
  id: PlayerId;
  seat: SeatNumber;
  name: string;
  token: string;
  connected: boolean;
}

export interface Room {
  code: string;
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

function makeSeat(seat: SeatNumber, name: string, token: string): Seat {
  return { id: `p${seat}`, seat, name: name.trim(), token, connected: true };
}

export function createRoom(code: string, name: string, token: string): Room {
  const host = makeSeat(1, name, token);
  return {
    code,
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
    return { ok: false, message: MESSAGES.roomFull };
  }
  if (!isValidName(name)) {
    return { ok: false, message: MESSAGES.nameRequired };
  }

  const freeSeat = SEAT_NUMBERS.find((number) => !room.seats.some((seat) => seat.seat === number));
  if (freeSeat === undefined) {
    return { ok: false, message: MESSAGES.roomFull };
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
    you: { id: you.id, role: null, alive: true, location: LOCATION_IDS[you.seat - 1] },
    players: room.seats.map((seat) => ({
      id: seat.id,
      seat: seat.seat,
      name: seat.name,
      connected: seat.connected,
      alive: true,
      isHost: seat.id === room.hostId,
      location: LOCATION_IDS[seat.seat - 1],
    })),
    canStart: you.id === room.hostId && room.seats.length === SEAT_NUMBERS.length,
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
