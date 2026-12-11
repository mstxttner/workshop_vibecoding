import { once } from "node:events";
import { createServer } from "node:http";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachGame } from "../../src/server/socket";
import type { LocationId } from "../../src/shared/locations";
import { MESSAGES } from "../../src/shared/messages";
import type {
  ClientToServerEvents,
  Clues,
  PlayerId,
  PlayerView,
  Role,
  ServerToClientEvents,
} from "../../src/shared/protocol";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
type ViewAt<Phase extends PlayerView["phase"]> = Extract<PlayerView, { phase: Phase }>;

const names = ["Alice", "Bruno", "Chloe", "Dario"];

function identity(name: string) {
  return { name, token: `test-token-${name}` };
}

function watch(socket: Client) {
  const views: PlayerView[] = [];
  const errors: { message: string }[] = [];
  const packets: { event: string; args: unknown[] }[] = [];
  socket.on("view", (view) => views.push(view));
  socket.on("error", (error) => errors.push(error));
  socket.onAny((event, ...args: unknown[]) => packets.push({ event, args }));
  return { socket, views, errors, packets };
}

type Player = ReturnType<typeof watch>;

async function update<Phase extends PlayerView["phase"]>(
  players: Player[],
  phase: Phase,
  send: () => void,
): Promise<ViewAt<Phase>[]> {
  const positions = players.map(({ views }) => views.length);
  send();
  return Promise.all(players.map(async ({ views }, index) => {
    return vi.waitFor(() => {
      const view = views[positions[index]];
      if (view?.phase !== phase) {
        throw new Error(`Expected a ${phase} view, received ${view?.phase ?? "no view"}`);
      }
      return view as ViewAt<Phase>;
    }, { timeout: 1200, interval: 10 });
  }));
}

async function refused(player: Player, message: string, send: () => void) {
  const position = player.errors.length;
  send();
  await vi.waitFor(() => expect(player.errors[position]).toEqual({ message }), {
    timeout: 1200,
    interval: 10,
  });
}

interface PacketCheck {
  playerId: PlayerId;
  role: Role;
  ownVote?: PlayerId | null;
  expectedClues?: Clues | null;
  verdict?: ViewAt<"verdict">;
}

function assertPrivatePackets(
  packets: Player["packets"],
  { playerId, role, ownVote = null, expectedClues, verdict }: PacketCheck,
): void {
  let checked = 0;
  let reachedVerdict = false;
  for (const { event, args } of packets) {
    const view = event === "view" ? (args[0] as PlayerView) : undefined;
    if (verdict && view === verdict) {
      reachedVerdict = true;
      break;
    }
    checked += 1;
    const payload = JSON.stringify(args);
    expect(payload).not.toContain("test-token-");
    if (role !== "werewolf") expect(payload).not.toContain("werewolf");
    expect(payload).not.toMatch(/"(roles|votes|nightLocations)"\s*:/);
    expect(payload.match(/"role"\s*:/g) ?? []).toHaveLength(view ? 1 : 0);
    if (view?.phase !== "hunt") {
      expect(payload).not.toMatch(/"hidingSpots"\s*:/);
    }
    if (!view) continue;
    expect(view.you.id).toBe(playerId);
    expect(view.you.role).toBe(view.phase === "lobby" ? null : role);
    if (view.phase === "hiding" || view.phase === "hunt") {
      expect(view.players.filter(({ id }) => id !== playerId).every(({ location }) => location === null))
        .toBe(true);
    }
    if (view.phase === "hunt" && role !== "werewolf") {
      expect(view.hidingSpots).toBeNull();
    }
    if (view.phase === "day") {
      expect(view.yourVote === null || view.yourVote === ownVote).toBe(true);
      if (expectedClues !== undefined) {
        expect(view.clues).toEqual(expectedClues);
      }
      expect(payload.match(/"clues"\s*:/g)).toHaveLength(1);
    }
  }
  expect(checked).toBeGreaterThan(0);
  if (verdict) {
    expect(reachedVerdict).toBe(true);
  }
}

describe("Socket.IO round", () => {
  let game: ReturnType<typeof attachGame>;
  let url: string;
  let gameTime: number;
  const clients: Player[] = [];

  beforeEach(async () => {
    gameTime = 0;
    const server = createServer();
    game = attachGame(server, () => gameTime);
    const listening = once(server, "listening");
    server.listen(0, "127.0.0.1");
    await listening;
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected a TCP server address");
    }
    url = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    for (const { socket } of clients.splice(0)) {
      socket.disconnect();
    }
    await game.close();
  });

  async function connect() {
    const socket: Client = io(url, { forceNew: true, reconnection: false });
    const player = watch(socket);
    clients.push(player);
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("connect_error", reject);
    });
    return player;
  }

  async function fullLobby() {
    const host = await connect();
    const [{ code }] = await update([host], "lobby", () => {
      host.socket.emit("room:create", identity(names[0]));
    });
    const players = [host];
    for (const name of names.slice(1)) {
      const player = await connect();
      players.push(player);
      await update(players, "lobby", () => {
        player.socket.emit("room:join", { code, ...identity(name) });
      });
    }
    return { players, code };
  }

  it("plays to a draw with four clients and keeps all earlier packets private", async () => {
    const { players } = await fullLobby();
    const initial = await update(players, "hiding", () => players[0].socket.emit("round:start"));
    // Learn the wolf only from the four individual views, as the players do.
    const wolf = initial.findIndex((view) => view.you.role === "werewolf");
    expect(initial.filter((view) => view.you.role === "werewolf")).toHaveLength(1);
    expect(initial.filter((view) => view.you.role === "villager")).toHaveLength(3);
    const ids = initial.map(({ you }) => you.id);
    const [companion, victim, witness] = players.map((_, index) => index).filter((index) => index !== wolf);
    const spots: LocationId[] = players.map((_, index) => (
      index === wolf || index === companion ? "well" : "forge"
    ));
    for (const [index, player] of players.entries()) {
      await update(players, index === 3 ? "hunt" : "hiding", () => {
        player.socket.emit("night:hide", { location: spots[index] });
      });
    }
    const wolfHunt = players[wolf].views.at(-1);
    expect(wolfHunt).toMatchObject({
      phase: "hunt",
      hidingSpots: ids.map((playerId, index) => ({ playerId, location: spots[index] })),
    });
    const dawn = await update(players, "day", () => {
      players[wolf].socket.emit("night:hunt", { victimId: ids[victim] });
    });
    const clues: [number, Clues | null][] = [
      [wolf, { yourHidingSpot: "well", sharedWith: [ids[companion]], sawLeave: null, witnessed: null }],
      [companion, { yourHidingSpot: "well", sharedWith: [ids[wolf]], sawLeave: ids[wolf], witnessed: null }],
      [victim, null],
      [witness, { yourHidingSpot: "forge", sharedWith: [ids[victim]], sawLeave: null, witnessed: ids[wolf] }],
    ];
    for (const [index, privateClues] of clues) {
      expect(dawn[index].clues).toEqual(privateClues);
      expect(dawn[index]).toMatchObject({
        victimId: ids[victim], bodyLocation: "forge", voteDelayMs: 60_000, votesCast: 0,
      });
      expect(dawn[index].players.map(({ location }, seat) => (
        seat === victim ? location === "forge" : location === initial[seat].you.location
      ))).toEqual([true, true, true, true]);
    }

    await refused(players[wolf], MESSAGES.discussionInProgress, () => {
      players[wolf].socket.emit("day:vote", { targetId: ids[companion] });
    });

    const destination = dawn[wolf].you.location === "mill" ? "chapel" : "mill";
    const moved = await update(players, "day", () => {
      players[wolf].socket.emit("day:move", { location: destination });
    });
    for (const view of moved) {
      expect(view.players[wolf].location).toBe(destination);
    }
    await refused(players[victim], MESSAGES.deadCannotAct, () => {
      players[victim].socket.emit("day:vote", { targetId: ids[wolf] });
    });
    gameTime += 60_000;
    const firstVote = await update(players, "day", () => {
      players[wolf].socket.emit("day:vote", { targetId: ids[companion] });
    });
    for (const [index, view] of firstVote.entries()) {
      expect(view.votesCast).toBe(1);
      expect(view.yourVote).toBe(index === wolf ? ids[companion] : null);
    }
    await refused(players[wolf], MESSAGES.alreadyDone, () => {
      players[wolf].socket.emit("day:vote", { targetId: ids[witness] });
    });
    await update(players, "day", () => {
      players[companion].socket.emit("day:vote", { targetId: ids[witness] });
    });
    const verdicts = await update(players, "verdict", () => {
      players[witness].socket.emit("day:vote", { targetId: ids[wolf] });
    });

    const expectedVotes: Record<number, PlayerId | null> = {
      [wolf]: ids[companion],
      [companion]: ids[witness],
      [victim]: null,
      [witness]: ids[wolf],
    };

    for (const [index, player] of players.entries()) {
      const expectedClues = clues.find(([seat]) => seat === index)?.[1];
      assertPrivatePackets(player.packets, {
        playerId: ids[index],
        role: initial[index].you.role!,
        ownVote: expectedVotes[index],
        expectedClues,
        verdict: verdicts[index],
      });

      expect(player.errors).toEqual(
        index === wolf ? [{ message: MESSAGES.discussionInProgress }, { message: MESSAGES.alreadyDone }] :
          index === victim ? [{ message: MESSAGES.deadCannotAct }] : [],
      );
      expect(verdicts[index]).toMatchObject({
        outcome: "draw",
        eliminatedId: null,
        victimId: ids[victim],
        roles: ids.map((playerId, seat) => ({ playerId, role: initial[seat].you.role })),
        nightLocations: ids.map((playerId, seat) => ({ playerId, location: spots[seat] })),
      });
      expect(verdicts[index].votes).toHaveLength(3);
      expect(verdicts[index].votes).toEqual(expect.arrayContaining([
        { voterId: ids[wolf], targetId: ids[companion] },
        { voterId: ids[companion], targetId: ids[witness] },
        { voterId: ids[witness], targetId: ids[wolf] },
      ]));
    }

    const code = verdicts[0].code;
    for (const { socket } of players) {
      socket.disconnect();
    }
    await vi.waitFor(() => expect(game.sockets.sockets.size).toBe(0), { timeout: 1200, interval: 10 });
    const visitor = await connect();
    await refused(visitor, MESSAGES.roomNotFound, () => {
      visitor.socket.emit("room:join", { code, ...identity("Alice") });
    });
  });

  it("allows only the host to start a full lobby once", async () => {
    const { players } = await fullLobby();
    const [host, guest, , fourth] = players;
    await refused(guest, MESSAGES.notHost, () => guest.socket.emit("round:start"));
    await update(players.slice(0, 3), "lobby", () => fourth.socket.disconnect());
    await refused(host, MESSAGES.needFourPlayers, () => host.socket.emit("round:start"));
    const replacement = await connect();
    players[3] = replacement;
    const code = host.views.at(-1)!.code;
    await update(players, "lobby", () => {
      replacement.socket.emit("room:join", { code, ...identity("Dario") });
    });
    await update(players, "hiding", () => host.socket.emit("round:start"));
    await refused(host, MESSAGES.wrongPhase, () => host.socket.emit("round:start"));
  });

  it("rejects round actions before the round and malformed requests during it", async () => {
    const { players } = await fullLobby();
    const [host] = players;
    const actions = [
      ["night:hide", { location: "well" }, { location: 42 }],
      ["night:hunt", { victimId: "p2" }, { victimId: false }],
      ["day:move", { location: "forge" }, { location: null }],
      ["day:vote", { targetId: "p2" }, { targetId: [] }],
      ["host:skip", undefined, {}],
    ] as const;
    const emit = host.socket.emit.bind(host.socket) as (event: string, payload?: unknown) => void;
    for (const [event, valid] of actions) {
      await refused(host, MESSAGES.wrongPhase, () => {
        if (valid === undefined) emit(event);
        else emit(event, valid);
      });
    }
    await refused(host, MESSAGES.invalidRequest, () => emit("round:start", {}));
    await update(players, "hiding", () => host.socket.emit("round:start"));
    for (const [event, valid, malformed] of actions) {
      await refused(host, MESSAGES.invalidRequest, () => emit(event, malformed));
      if (valid !== undefined) {
        await refused(host, MESSAGES.invalidRequest, () => emit(event));
      }
    }
    await refused(host, MESSAGES.unknownLocation, () => emit("night:hide", { location: "forest" }));
    await update(players, "hiding", () => host.socket.emit("night:hide", { location: "well" }));
  });

  it("keeps the disconnected host's seat, lets the next host skip and restores the role", async () => {
    const { players, code } = await fullLobby();
    const [host, nextHost, ...others] = players;
    const initial = await update(players, "hiding", () => host.socket.emit("round:start"));
    const [original] = initial;
    const connected = [nextHost, ...others];
    for (const player of connected) {
      await update(players, "hiding", () => player.socket.emit("night:hide", { location: "mill" }));
    }
    await refused(host, MESSAGES.cannotSkip, () => host.socket.emit("host:skip"));
    const [absent] = await update(connected, "hiding", () => host.socket.disconnect());
    expect(absent.players).toHaveLength(4);
    expect(absent.players[0]).toMatchObject({ id: original.you.id, connected: false, isHost: false });
    expect(absent.players[1]).toMatchObject({ connected: true, isHost: true });
    expect(absent.canSkip).toBe(true);

    const visitor = await connect();
    await refused(visitor, MESSAGES.roomFull, () => {
      visitor.socket.emit("room:join", { code, ...identity("Emma") });
    });
    await refused(others[0], MESSAGES.notHost, () => others[0].socket.emit("host:skip"));
    await update(connected, "hunt", () => nextHost.socket.emit("host:skip"));

    const packetsBeforeReconnect = connected.map(({ packets }) => packets.length);
    const returning = await connect();
    const [resumed, current] = await update([returning, ...connected], "hunt", () => {
      returning.socket.emit("room:join", { code, ...identity("Alice"), name: "Emma" });
    });
    expect(resumed.you).toEqual(original.you);
    expect(resumed.players[0]).toMatchObject({ name: "Alice", connected: true, isHost: false });
    expect(current.players[1].isHost).toBe(true);
    expect(current.canSkip).toBe(false);

    assertPrivatePackets(returning.packets, {
      playerId: original.you.id,
      role: original.you.role!,
    });
    for (const [index, player] of connected.entries()) {
      assertPrivatePackets(player.packets.slice(packetsBeforeReconnect[index]), {
        playerId: initial[index + 1].you.id,
        role: initial[index + 1].you.role!,
      });
    }
  });

  it("keeps an active round room when everyone disconnects and makes the first returner host", async () => {
    const { players, code } = await fullLobby();
    const initial = await update(players, "hiding", () => players[0].socket.emit("round:start"));

    for (const { socket } of players) {
      socket.disconnect();
    }
    await vi.waitFor(() => expect(game.sockets.sockets.size).toBe(0), { timeout: 1200, interval: 10 });

    const returning = await connect();
    const [resumed] = await update([returning], "hiding", () => {
      returning.socket.emit("room:join", { code, ...identity("Chloe") });
    });
    expect(resumed.you).toEqual(initial[2].you);
    expect(resumed.players.map(({ id, connected, isHost }) => ({ id, connected, isHost }))).toEqual([
      { id: "p1", connected: false, isHost: false },
      { id: "p2", connected: false, isHost: false },
      { id: "p3", connected: true, isHost: true },
      { id: "p4", connected: false, isHost: false },
    ]);

    const [hidden] = await update([returning], "hiding", () => {
      returning.socket.emit("night:hide", { location: "chapel" });
    });
    expect(hidden.canSkip).toBe(true);
    await update([returning], "hunt", () => returning.socket.emit("host:skip"));
    assertPrivatePackets(returning.packets, {
      playerId: initial[2].you.id,
      role: initial[2].you.role!,
    });
  });

  it("refuses round events with notInRoom when the socket is not in any room", async () => {
    const outsider = await connect();
    const emit = outsider.socket.emit.bind(outsider.socket) as (event: string, payload?: unknown) => void;
    const roundEvents = [
      ["round:start", undefined],
      ["night:hide", { location: "well" }],
      ["night:hunt", { victimId: "p2" }],
      ["day:move", { location: "forge" }],
      ["day:vote", { targetId: "p2" }],
      ["host:skip", undefined],
    ] as const;

    for (const [event, payload] of roundEvents) {
      await refused(outsider, MESSAGES.notInRoom, () => {
        if (payload === undefined) emit(event);
        else emit(event, payload);
      });
    }
  });

  it("lets the host skip a disconnected voter during the day and records an abstention", async () => {
    const { players } = await fullLobby();
    const initial = await update(players, "hiding", () => players[0].socket.emit("round:start"));
    const wolf = initial.findIndex((view) => view.you.role === "werewolf");
    const ids = initial.map(({ you }) => you.id);
    const victim = players.findIndex((_, index) => index !== wolf);
    const [firstVoter, secondVoter, absentVoter] = players
      .map((_, index) => index)
      .filter((index) => index !== victim);

    for (const [index, player] of players.entries()) {
      await update(players, index === 3 ? "hunt" : "hiding", () => {
        player.socket.emit("night:hide", { location: "well" });
      });
    }
    await update(players, "day", () => {
      players[wolf].socket.emit("night:hunt", { victimId: ids[victim] });
    });

    gameTime += 60_000;
    await update(players, "day", () => {
      players[firstVoter].socket.emit("day:vote", { targetId: ids[absentVoter] });
    });
    const beforeDisconnect = await update(players, "day", () => {
      players[secondVoter].socket.emit("day:vote", { targetId: ids[absentVoter] });
    });
    expect(beforeDisconnect.every((view) => !view.canSkip)).toBe(true);

    const connectedIndices = players
      .map((_, index) => index)
      .filter((index) => index !== absentVoter);
    const connected = connectedIndices.map((index) => players[index]);
    const afterDisconnect = await update(connected, "day", () => {
      players[absentVoter].socket.disconnect();
    });
    const hostPos = afterDisconnect.findIndex((view) => (
      view.players.find(({ id }) => id === view.you.id)?.isHost
    ));
    expect(hostPos).toBeGreaterThanOrEqual(0);
    expect(afterDisconnect[hostPos].canSkip).toBe(true);

    const verdicts = await update(connected, "verdict", () => {
      connected[hostPos].socket.emit("host:skip");
    });

    const expectedVotes: Record<number, PlayerId | null> = {
      [firstVoter]: ids[absentVoter],
      [secondVoter]: ids[absentVoter],
      [victim]: null,
    };
    for (const [pos, playerIndex] of connectedIndices.entries()) {
      assertPrivatePackets(connected[pos].packets, {
        playerId: ids[playerIndex],
        role: initial[playerIndex].you.role!,
        ownVote: expectedVotes[playerIndex],
        verdict: verdicts[pos],
      });
      expect(verdicts[pos]).toMatchObject({
        outcome: absentVoter === wolf ? "villagers" : "werewolf",
        eliminatedId: ids[absentVoter],
      });
      expect(verdicts[pos].votes).toHaveLength(3);
      expect(verdicts[pos].votes).toEqual(expect.arrayContaining([
        { voterId: ids[firstVoter], targetId: ids[absentVoter] },
        { voterId: ids[secondVoter], targetId: ids[absentVoter] },
        { voterId: ids[absentVoter], targetId: null },
      ]));
    }
  });

  it("starts a 6-player room only when full and plays a private round to verdict", async () => {
    const host = await connect();
    const [{ code }] = await update([host], "lobby", () => {
      host.socket.emit("room:create", { name: "Joueur 1", token: "tok-r6-1", maxPlayers: 6 });
    });

    const players = [host];
    for (let seat = 2; seat <= 5; seat += 1) {
      const guest = await connect();
      players.push(guest);
      await update(players, "lobby", () => {
        guest.socket.emit("room:join", { code, name: `Joueur ${seat}`, token: `tok-r6-${seat}` });
      });
    }

    // Cannot start with 5/6 players.
    await refused(host, "Il faut 6 joueurs pour lancer la partie.", () => {
      host.socket.emit("round:start");
    });

    const sixth = await connect();
    players.push(sixth);
    await update(players, "lobby", () => {
      sixth.socket.emit("room:join", { code, name: "Joueur 6", token: "tok-r6-6" });
    });

    const initial = await update(players, "hiding", () => host.socket.emit("round:start"));
    const wolf = initial.findIndex((view) => view.you.role === "werewolf");
    expect(initial.filter((view) => view.you.role === "werewolf")).toHaveLength(1);
    expect(initial.filter((view) => view.you.role === "villager")).toHaveLength(5);

    // A 7th player cannot join during the active 6-player round.
    const outsider = await connect();
    await refused(outsider, "Salle complète (6/6)", () => {
      outsider.socket.emit("room:join", { code, name: "Joueur 7", token: "tok-r6-7" });
    });

    const ids = initial.map(({ you }) => you.id);
    const victim = players.findIndex((_, index) => index !== wolf);
    for (const [index, player] of players.entries()) {
      await update(players, index === players.length - 1 ? "hunt" : "hiding", () => {
        player.socket.emit("night:hide", { location: index === victim ? "forge" : "well" });
      });
    }

    const dawn = await update(players, "day", () => {
      players[wolf].socket.emit("night:hunt", { victimId: ids[victim] });
    });
    for (const view of dawn) {
      expect(view.votersTotal).toBe(5);
      expect(view.bodyLocation).toBe("forge");
      expect(view.voteDelayMs).toBe(60_000);
    }
    gameTime += 60_000;

    const livingIndices = players.map((_, index) => index).filter((index) => index !== victim);
    const targetForWolf = livingIndices.find((index) => index !== wolf)!;
    let verdicts: ViewAt<"verdict">[] = [];
    for (const [step, voterIndex] of livingIndices.entries()) {
      const targetId = voterIndex === wolf ? ids[targetForWolf] : ids[wolf];
      if (step === livingIndices.length - 1) {
        verdicts = await update(players, "verdict", () => {
          players[voterIndex].socket.emit("day:vote", { targetId });
        });
      } else {
        await update(players, "day", () => {
          players[voterIndex].socket.emit("day:vote", { targetId });
        });
      }
    }

    for (const [index, player] of players.entries()) {
      assertPrivatePackets(player.packets, {
        playerId: ids[index],
        role: initial[index].you.role!,
        ownVote: index === victim ? null : index === wolf ? ids[targetForWolf] : ids[wolf],
        verdict: verdicts[index],
      });
      expect(verdicts[index].outcome).toBe("villagers");
      expect(verdicts[index].eliminatedId).toBe(ids[wolf]);
      expect(verdicts[index].roles).toHaveLength(6);
      expect(verdicts[index].votes).toHaveLength(5);
    }
  });
});
