import { once } from "node:events";
import { createServer } from "node:http";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { attachGame } from "../../src/server/socket";
import { MESSAGES } from "../../src/shared/messages";
import { EVENTS } from "../../src/shared/protocol";
import type { ClientToServerEvents, LobbyView, ServerToClientEvents } from "../../src/shared/protocol";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const alice = { name: "Alice", token: "test-token-Alice" };
const bruno = { name: "Bruno", token: "test-token-Bruno" };
const chloe = { name: "Chloe", token: "test-token-Chloe" };
const dario = { name: "Dario", token: "test-token-Dario" };
const emma = { name: "Emma", token: "test-token-Emma" };

function nextLobby(client: Client, playerCount?: number): Promise<LobbyView> {
  return new Promise((resolve, reject) => {
    const onView: ServerToClientEvents["view"] = (view) => {
      if (view.phase !== "lobby") {
        client.off(EVENTS.server.view, onView);
        reject(new Error(`Expected lobby, received ${view.phase}`));
      } else if (playerCount === undefined || view.players.length === playerCount) {
        client.off(EVENTS.server.view, onView);
        resolve(view);
      }
    };
    client.on(EVENTS.server.view, onView);
  });
}

function nextError(client: Client): Promise<{ message: string }> {
  return new Promise((resolve) => client.once(EVENTS.server.error, resolve));
}

describe("Socket.IO lobby", () => {
  let game: ReturnType<typeof attachGame>;
  let serverUrl: string;
  const clients: Client[] = [];

  beforeEach(async () => {
    const httpServer = createServer();
    game = attachGame(httpServer);
    const listening = once(httpServer, "listening");
    httpServer.listen(0, "127.0.0.1");
    await listening;
    const address = httpServer.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected a TCP server address");
    }
    serverUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) {
      client.disconnect();
    }
    await game.close();
  });

  async function connect() {
    const client: Client = io(serverUrl, { forceNew: true, reconnection: false });
    clients.push(client);
    await new Promise<void>((resolve, reject) => {
      client.once("connect", resolve);
      client.once("connect_error", reject);
    });
    return client;
  }

  async function createLobby(host: Client) {
    const view = nextLobby(host);
    host.emit(EVENTS.client.createRoom, alice);
    return (await view).code;
  }

  it("sends all four seats to every player and refuses the fifth client", async () => {
    const [host, second, third, fourth, fifth] = await Promise.all([
      connect(), connect(), connect(), connect(), connect(),
    ]);
    const code = await createLobby(host);

    const secondView = nextLobby(second);
    second.emit(EVENTS.client.joinRoom, { code, ...bruno });
    expect((await secondView).players).toHaveLength(2);

    const thirdView = nextLobby(third);
    third.emit(EVENTS.client.joinRoom, { code, ...chloe });
    expect((await thirdView).players).toHaveLength(3);

    const fullViews = Promise.all([host, second, third, fourth].map((client) => nextLobby(client, 4)));
    fourth.emit(EVENTS.client.joinRoom, { code, ...dario });
    const views = await fullViews;

    for (const [index, view] of views.entries()) {
      expect(view.code).toBe(code);
      expect(view.players.map(({ name, seat }) => [name, seat])).toEqual([
        ["Alice", 1], ["Bruno", 2], ["Chloe", 3], ["Dario", 4],
      ]);
      expect(view.you.id).toBe(`p${index + 1}`);
      expect(view.canStart).toBe(index === 0);
      expect(JSON.stringify(view)).not.toContain("test-token-");
    }

    const error = nextError(fifth);
    fifth.emit(EVENTS.client.joinRoom, { code, ...emma });
    expect(await error).toEqual({ message: "Salle complète (4/4)" });
  });

  it("refuses an unknown room code and an invalid creator name", async () => {
    const client = await connect();

    const unknownRoom = nextError(client);
    client.emit(EVENTS.client.joinRoom, { code: "ABCD", ...emma });
    expect(await unknownRoom).toEqual({ message: MESSAGES.roomNotFound });

    const invalidName = nextError(client);
    client.emit(EVENTS.client.createRoom, { ...emma, name: " " });
    expect(await invalidName).toEqual({ message: MESSAGES.nameRequired });
  });

  it("reuses a seat on a second connection and frees it when that connection leaves", async () => {
    const [host, replacement, second] = await Promise.all([connect(), connect(), connect()]);
    const code = await createLobby(host);

    const secondView = nextLobby(second);
    second.emit(EVENTS.client.joinRoom, { code, ...bruno });
    await secondView;

    const resumedView = Promise.all([nextLobby(replacement), nextLobby(second)]);
    replacement.emit(EVENTS.client.joinRoom, { code, ...alice });
    const [resumed, room] = await resumedView;
    expect(resumed.you.id).toBe("p1");
    expect(room.players.map((player) => player.id)).toEqual(["p1", "p2"]);

    host.disconnect();
    const updated = nextLobby(second);
    replacement.disconnect();
    expect((await updated).players).toMatchObject([{ id: "p2", isHost: true }]);

    // The Socket.IO server has processed the last departure before we try the code again.
    const secondSocket = second.id && game.sockets.sockets.get(second.id);
    if (!secondSocket) {
      throw new Error("Expected the remaining player to still be connected");
    }
    const disconnected = once(secondSocket, "disconnect");
    second.disconnect();
    await disconnected;

    const visitor = await connect();
    const error = nextError(visitor);
    visitor.emit(EVENTS.client.joinRoom, { code, ...emma });
    expect(await error).toEqual({ message: MESSAGES.roomNotFound });
  });

  it("tells the replaced connection why it is closed (review of lot S)", async () => {
    const [host, replacement, second] = await Promise.all([connect(), connect(), connect()]);
    const code = await createLobby(host);
    const secondView = nextLobby(second);
    second.emit(EVENTS.client.joinRoom, { code, ...bruno });
    await secondView;

    const oldError = nextError(host);
    const oldClosed = new Promise<string>((resolve) => host.once("disconnect", resolve));
    const roomView = nextLobby(second);
    replacement.emit(EVENTS.client.joinRoom, { code, ...alice });

    expect(await oldError).toEqual({ message: MESSAGES.seatTaken });
    expect(await oldClosed).toBe("io server disconnect");
    expect((await roomView).players.map((player) => player.id)).toEqual(["p1", "p2"]);
  });

  it("answers malformed payloads with an error and keeps serving (review of lot S)", async () => {
    const client = await connect();
    const send = client.emit.bind(client) as (event: string, payload?: unknown) => void;
    const bad = [null, 42, { code: {}, name: [], token: 5 }];
    for (const payload of bad) {
      for (const event of [EVENTS.client.createRoom, EVENTS.client.joinRoom]) {
        const error = nextError(client);
        send(event, payload);
        expect((await error).message).toBeTruthy();
      }
    }
    // Still alive: a valid creation works.
    expect(await createLobby(client)).toMatch(/^[A-Z]{4}$/);
  });

  it("refuses an empty or oversized token with invalidRequest (review of lot S)", async () => {
    const client = await connect();
    for (const token of ["", "x".repeat(200)]) {
      const error = nextError(client);
      client.emit(EVENTS.client.createRoom, { name: "Emma", token });
      expect(await error).toEqual({ message: MESSAGES.invalidRequest });
    }
  });

  it("accepts a room code typed in lower case with spaces (review of lot S)", async () => {
    const [host, guest] = await Promise.all([connect(), connect()]);
    const code = await createLobby(host);
    const view = nextLobby(guest);
    guest.emit(EVENTS.client.joinRoom, { code: ` ${code.toLowerCase()} `, ...bruno });
    expect((await view).code).toBe(code);
  });

  it("deletes the first room when its only player creates another (review of lot S)", async () => {
    const [host, visitor] = await Promise.all([connect(), connect()]);
    const first = await createLobby(host);
    const second = await createLobby(host);
    expect(second).not.toBe(first);
    const error = nextError(visitor);
    visitor.emit(EVENTS.client.joinRoom, { code: first, ...emma });
    expect(await error).toEqual({ message: MESSAGES.roomNotFound });
  });

  it("keeps the room open when its only socket joins with a new token", async () => {
    const [host, visitor] = await Promise.all([connect(), connect()]);
    const code = await createLobby(host);

    const newSeat = nextLobby(host);
    host.emit(EVENTS.client.joinRoom, { code, ...bruno });
    expect((await newSeat).players).toMatchObject([{ id: "p2", isHost: true }]);

    const reply = Promise.race([nextLobby(visitor), nextError(visitor)]);
    visitor.emit(EVENTS.client.joinRoom, { code, ...emma });
    expect(await reply).toMatchObject({ players: [{ id: "p1" }, { id: "p2" }] });
  });
});
