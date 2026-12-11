import type { Server as HttpServer } from "node:http";
import type { Http2SecureServer } from "node:http2";
import { Server } from "socket.io";
import type { Socket } from "socket.io";
import { MESSAGES } from "../shared/messages";
import { EVENTS } from "../shared/protocol";
import type { ClientToServerEvents, PlayerId, ServerToClientEvents } from "../shared/protocol";
import { createRoom, isValidName, joinRoom, leaveRoom, lobbyView, makeRoomCode, ROOM_CODE_LIMIT } from "./rooms";
import type { Room } from "./rooms";

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

interface Lobby {
  room: Room;
  sockets: Map<PlayerId, GameSocket>;
}

interface Membership {
  lobby: Lobby;
  playerId: PlayerId;
}

function sendViews(lobby: Lobby): void {
  for (const [playerId, socket] of lobby.sockets) {
    socket.emit(EVENTS.server.view, lobbyView(lobby.room, playerId));
  }
}

const MAX_TOKEN_LENGTH = 128;

function isValidToken(token: unknown): token is string {
  return typeof token === "string" && token.trim().length > 0 && token.length <= MAX_TOKEN_LENGTH;
}

// Room codes are typed by players: accept lower case and stray spaces.
function normalizeCode(code: unknown): string {
  return typeof code === "string" ? code.trim().toUpperCase() : "";
}

export function attachGame(httpServer: HttpServer | Http2SecureServer) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer);
  const lobbies = new Map<string, Lobby>();
  const memberships = new Map<GameSocket, Membership>();

  function releaseSeat(socket: GameSocket): Lobby | undefined {
    const membership = memberships.get(socket);
    if (!membership) {
      return;
    }

    const { lobby, playerId } = membership;
    memberships.delete(socket);
    lobby.sockets.delete(playerId);
    leaveRoom(lobby.room, playerId);
    if (lobby.room.seats.length === 0) {
      lobbies.delete(lobby.room.code);
    }
    return lobby;
  }

  function occupySeat(socket: GameSocket, lobby: Lobby, playerId: PlayerId): void {
    const current = memberships.get(socket);
    if (current?.lobby === lobby && current.playerId === playerId) {
      sendViews(lobby);
      return;
    }

    const previousLobby = releaseSeat(socket);
    const replacedSocket = lobby.sockets.get(playerId);
    if (replacedSocket) {
      // Releasing the old connection must not free the returning player's seat.
      memberships.delete(replacedSocket);
      replacedSocket.emit(EVENTS.server.error, { message: MESSAGES.seatTaken });
      replacedSocket.disconnect();
    }

    lobby.sockets.set(playerId, socket);
    memberships.set(socket, { lobby, playerId });
    if (previousLobby && previousLobby !== lobby) {
      sendViews(previousLobby);
    }
    sendViews(lobby);
  }

  io.on("connection", (socket) => {
    socket.on(EVENTS.client.createRoom, (payload) => {
      const { name, token } = payload ?? {};
      if (!isValidName(name)) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.nameRequired });
        return;
      }
      if (!isValidToken(token) || lobbies.size === ROOM_CODE_LIMIT) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.invalidRequest });
        return;
      }

      const code = makeRoomCode(Math.random, new Set(lobbies.keys()));
      const room = createRoom(code, name, token);
      const lobby: Lobby = { room, sockets: new Map() };
      lobbies.set(code, lobby);
      occupySeat(socket, lobby, room.seats[0].id);
    });

    socket.on(EVENTS.client.joinRoom, (payload) => {
      const { code, name, token } = payload ?? {};
      const lobby = lobbies.get(normalizeCode(code));
      if (!lobby) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.roomNotFound });
        return;
      }
      if (!isValidToken(token)) {
        socket.emit(EVENTS.server.error, { message: MESSAGES.invalidRequest });
        return;
      }

      const result = joinRoom(lobby.room, name, token);
      if (!result.ok) {
        socket.emit(EVENTS.server.error, { message: result.message });
        return;
      }
      occupySeat(socket, lobby, result.playerId);
    });

    socket.on("disconnect", () => {
      const lobby = releaseSeat(socket);
      if (lobby) {
        sendViews(lobby);
      }
    });
  });

  return io;
}
