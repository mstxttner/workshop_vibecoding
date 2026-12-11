import type { Server as HttpServer } from "node:http";
import type { Http2SecureServer } from "node:http2";
import { Server } from "socket.io";
import type { Socket } from "socket.io";
import { MESSAGES, needPlayersMessage } from "../shared/messages";
import { DEFAULT_MAX_PLAYERS, EVENTS, isValidMaxPlayers } from "../shared/protocol";
import type { ClientToServerEvents, PlayerId, ServerToClientEvents } from "../shared/protocol";
import {
  createRoom, disconnectRoundSeat, isValidName, joinRoom, leaveRoom, lobbyView, makeRoomCode, ROOM_CODE_LIMIT,
} from "./rooms";
import type { Room } from "./rooms";
import { hide, hunt, move, skip, startRound, viewFor, vote } from "./round";
import type { Result, Round, ViewContext } from "./round";

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

interface GameRoom {
  room: Room;
  sockets: Map<PlayerId, GameSocket>;
}

interface Membership {
  gameRoom: GameRoom;
  playerId: PlayerId;
}

function roundContext({ room, sockets }: GameRoom, hostId: PlayerId): ViewContext {
  const connected: ViewContext["connected"] = {};
  for (const { id } of room.seats) {
    connected[id] = sockets.has(id);
  }
  return { code: room.code, hostId, connected };
}

function sendViews(gameRoom: GameRoom, now: number): void {
  const { room, sockets } = gameRoom;
  if (room.hostId === null) return;

  const round = room.round;
  const context = roundContext(gameRoom, room.hostId);
  for (const [playerId, socket] of sockets) {
    const view = round ? viewFor(round, playerId, context, now) : lobbyView(room, playerId);
    socket.emit(EVENTS.server.view, view);
  }
}

const MAX_TOKEN_LENGTH = 128;
const INVALID_REQUEST = { ok: false, message: MESSAGES.invalidRequest } as const;

function isValidToken(token: unknown): token is string {
  return typeof token === "string" && token.trim().length > 0 && token.length <= MAX_TOKEN_LENGTH;
}

// Room codes are typed by players: accept lower case and stray spaces.
function normalizeCode(code: unknown): string {
  return typeof code === "string" ? code.trim().toUpperCase() : "";
}

export function attachGame(httpServer: HttpServer | Http2SecureServer, now = Date.now) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer);
  const rooms = new Map<string, GameRoom>();
  const memberships = new Map<GameSocket, Membership>();

  function releaseSeat(socket: GameSocket): GameRoom | undefined {
    const membership = memberships.get(socket);
    if (!membership) {
      return;
    }

    const { gameRoom, playerId } = membership;
    const { room, sockets } = gameRoom;
    memberships.delete(socket);
    sockets.delete(playerId);
    if (room.round) {
      disconnectRoundSeat(room, playerId);
    } else {
      leaveRoom(room, playerId);
    }
    if (room.hostId === null && (room.phase === "lobby" || room.phase === "verdict")) {
      rooms.delete(room.code);
    }
    return gameRoom;
  }

  function occupySeat(socket: GameSocket, gameRoom: GameRoom, playerId: PlayerId): void {
    const current = memberships.get(socket);
    if (current?.gameRoom === gameRoom && current.playerId === playerId) {
      sendViews(gameRoom, now());
      return;
    }

    const previousRoom = releaseSeat(socket);
    const replacedSocket = gameRoom.sockets.get(playerId);
    if (replacedSocket) {
      // Releasing the old connection must not free the returning player's seat.
      memberships.delete(replacedSocket);
      replacedSocket.emit(EVENTS.server.error, { message: MESSAGES.seatTaken });
      replacedSocket.disconnect();
    }

    gameRoom.sockets.set(playerId, socket);
    memberships.set(socket, { gameRoom, playerId });
    if (previousRoom && previousRoom !== gameRoom) {
      sendViews(previousRoom, now());
    }
    sendViews(gameRoom, now());
  }

  function runRoundAction(
    socket: GameSocket,
    action: (round: Round, playerId: PlayerId, context: ViewContext) => Result,
  ): void {
    const membership = memberships.get(socket);
    if (!membership) {
      socket.emit(EVENTS.server.error, { message: MESSAGES.notInRoom });
      return;
    }
    const room = membership.gameRoom.room;
    if (!room.round || room.hostId === null) {
      socket.emit(EVENTS.server.error, { message: MESSAGES.wrongPhase });
      return;
    }

    const { gameRoom, playerId } = membership;
    const result = action(room.round, playerId, roundContext(gameRoom, room.hostId));
    if (!result.ok) {
      socket.emit(EVENTS.server.error, { message: result.message });
      return;
    }
    sendViews(gameRoom, now());
  }

  io.on("connection", (socket) => {
    socket.on(EVENTS.client.createRoom, (payload) => {
      const { name, token, maxPlayers } = payload ?? {};
      if (!isValidName(name)) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.nameRequired });
        return;
      }
      if (!isValidToken(token) || rooms.size === ROOM_CODE_LIMIT) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.invalidRequest });
        return;
      }
      const capacity = maxPlayers === undefined ? DEFAULT_MAX_PLAYERS : maxPlayers;
      if (!isValidMaxPlayers(capacity)) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.invalidCapacity });
        return;
      }

      const code = makeRoomCode(Math.random, new Set(rooms.keys()));
      const room = createRoom(code, name, token, capacity);
      const gameRoom: GameRoom = { room, sockets: new Map() };
      rooms.set(code, gameRoom);
      occupySeat(socket, gameRoom, room.seats[0].id);
    });

    socket.on(EVENTS.client.joinRoom, (payload) => {
      const { code, name, token } = payload ?? {};
      const gameRoom = rooms.get(normalizeCode(code));
      if (!gameRoom) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.roomNotFound });
        return;
      }
      if (!isValidToken(token)) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.invalidRequest });
        return;
      }

      const result = joinRoom(gameRoom.room, name, token);
      if (!result.ok) {
        socket.emit(EVENTS.server.error, { message: result.message });
        return;
      }
      occupySeat(socket, gameRoom, result.playerId);
    });

    socket.on(EVENTS.client.startRound, (...args: unknown[]) => {
      const membership = memberships.get(socket);
      if (!membership) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.notInRoom });
        return;
      }
      const room = membership.gameRoom.room;
      if (room.phase !== "lobby") {
        socket.emit(EVENTS.server.error, { message: MESSAGES.wrongPhase });
        return;
      }
      if (args.length !== 0) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.invalidRequest });
        return;
      }
      if (membership.playerId !== room.hostId) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.notHost });
        return;
      }
      if (room.seats.length !== room.maxPlayers) {
        socket.emit(EVENTS.server.error, { message: needPlayersMessage(room.maxPlayers) });
        return;
      }

      const players = room.seats.map(({ id, name, seat }) => ({ id, name, seat }));
      room.round = startRound(players, Math.random);
      sendViews(membership.gameRoom, now());
    });

    socket.on(EVENTS.client.hide, (payload) => {
      runRoundAction(socket, (round, playerId) =>
        typeof payload?.location === "string" ? hide(round, playerId, payload.location) : INVALID_REQUEST,
      );
    });

    socket.on(EVENTS.client.hunt, (payload) => {
      runRoundAction(socket, (round, playerId) =>
        typeof payload?.victimId === "string" ? hunt(round, playerId, payload.victimId, now()) : INVALID_REQUEST,
      );
    });

    socket.on(EVENTS.client.move, (payload) => {
      runRoundAction(socket, (round, playerId) =>
        typeof payload?.location === "string" ? move(round, playerId, payload.location) : INVALID_REQUEST,
      );
    });

    socket.on(EVENTS.client.vote, (payload) => {
      runRoundAction(socket, (round, playerId) =>
        typeof payload?.targetId === "string" ? vote(round, playerId, payload.targetId, now()) : INVALID_REQUEST,
      );
    });

    socket.on(EVENTS.client.skip, (...args: unknown[]) => {
      runRoundAction(socket, (round, playerId, context) => args.length === 0
        ? skip(round, playerId, context.hostId, context.connected, Math.random, now())
        : INVALID_REQUEST,
      );
    });

    socket.on("disconnect", () => {
      const gameRoom = releaseSeat(socket);
      if (gameRoom) {
        sendViews(gameRoom, now());
      }
    });
  });

  return io;
}
