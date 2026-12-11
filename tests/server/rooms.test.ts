import { describe, expect, it } from "vitest";
import { createRoom, joinRoom, leaveRoom, lobbyView, makeRoomCode } from "../../src/server/rooms";
import { LOCATION_IDS } from "../../src/shared/locations";
import { MESSAGES } from "../../src/shared/messages";

const code = "ABCD";
const names = ["Alice", "Bruno", "Chloe", "Dario"];
const tokens = names.map((name) => `test-token-${name}`);

function fullRoom() {
  const room = createRoom(code, names[0], tokens[0]);
  for (let index = 1; index < names.length; index += 1) {
    expect(joinRoom(room, names[index], tokens[index])).toEqual({ ok: true, playerId: `p${index + 1}` });
  }
  return room;
}

describe("lobby rooms", () => {
  it("creates a lobby with the creator as host in seat one", () => {
    const room = createRoom(code, " Alice ", tokens[0]);

    expect(room).toMatchObject({ code, hostId: "p1", phase: "lobby" });
    expect(lobbyView(room, "p1")).toMatchObject({
      canStart: false,
      players: [{ id: "p1", seat: 1, name: "Alice", connected: true, isHost: true }],
    });
  });

  it("fits four players and refuses a fifth seat", () => {
    const room = fullRoom();

    expect(joinRoom(room, "Emma", "test-token-Emma")).toEqual({ ok: false, message: MESSAGES.roomFull });
    expect(lobbyView(room, "p1").players.map((player) => player.name)).toEqual(names);
  });

  it("checks the length of trimmed names before adding a player", () => {
    const room = createRoom(code, names[0], tokens[0]);

    expect(joinRoom(room, "  ", tokens[1])).toEqual({ ok: false, message: MESSAGES.nameRequired });
    expect(joinRoom(room, "B".repeat(17), tokens[1])).toEqual({ ok: false, message: MESSAGES.nameRequired });
    expect(joinRoom(room, ` ${"B".repeat(16)} `, tokens[1])).toEqual({ ok: true, playerId: "p2" });
    expect(lobbyView(room, "p2").players[1].name).toBe("B".repeat(16));
  });

  it("returns the original seat for a known token even when the room is full", () => {
    const room = fullRoom();

    expect(joinRoom(room, "Emma", tokens[1])).toEqual({ ok: true, playerId: "p2" });
    expect(lobbyView(room, "p2").players.map((player) => player.name)).toEqual(names);
  });

  it("hands hosting to the next occupied seat and reuses the lowest free seat", () => {
    const room = fullRoom();

    leaveRoom(room, "p2");
    leaveRoom(room, "p1");

    expect(room.hostId).toBe("p3");
    expect(lobbyView(room, "p3").canStart).toBe(false);
    expect(joinRoom(room, "Emma", "test-token-Emma")).toEqual({ ok: true, playerId: "p1" });
    expect(lobbyView(room, "p3").players.map((player) => [player.seat, player.isHost])).toEqual([
      [1, false], [3, true], [4, false],
    ]);
  });

  it("builds one view per player with public seats and no tokens", () => {
    const room = fullRoom();

    for (let index = 0; index < names.length; index += 1) {
      const view = lobbyView(room, `p${index + 1}`);
      expect(view).toEqual({
        code,
        phase: "lobby",
        maxPlayers: 4,
        you: { id: `p${index + 1}`, role: null, alive: true, location: LOCATION_IDS[index] },
        canStart: index === 0,
        canSkip: false,
        players: names.map((name, seatIndex) => ({
          id: `p${seatIndex + 1}`, seat: seatIndex + 1, name, connected: true,
          alive: true, isHost: seatIndex === 0, location: LOCATION_IDS[seatIndex],
        })),
      });
      for (const token of tokens) {
        expect(JSON.stringify(view)).not.toContain(token);
      }
    }
  });

  it("makes four-letter codes and avoids taken codes even with repeated random values", () => {
    expect(makeRoomCode(() => 0, new Set())).toBe("AAAA");
    const taken = new Set(["AAAA", "AAAB"]);
    const code = makeRoomCode(() => 0, taken);

    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
    expect(taken.has(code)).toBe(false);
  });

  it("supports configurable capacity up to 32 seats with shared spawn locations and exact full message", () => {
    const room = createRoom(code, "Joueur 1", "tok-1", 6);
    expect(room.maxPlayers).toBe(6);
    expect(lobbyView(room, "p1").maxPlayers).toBe(6);

    for (let seat = 2; seat <= 5; seat += 1) {
      expect(joinRoom(room, `Joueur ${seat}`, `tok-${seat}`)).toEqual({ ok: true, playerId: `p${seat}` });
      expect(lobbyView(room, "p1").canStart).toBe(false);
    }

    expect(joinRoom(room, "Joueur 6", "tok-6")).toEqual({ ok: true, playerId: "p6" });
    const hostView = lobbyView(room, "p1");
    expect(hostView.maxPlayers).toBe(6);
    expect(hostView.canStart).toBe(true);
    expect(lobbyView(room, "p6").canStart).toBe(false);
    expect(hostView.players.map((p) => p.location)).toEqual([
      "well", "forge", "chapel", "mill", "well", "forge",
    ]);

    expect(joinRoom(room, "Joueur 7", "tok-7")).toEqual({
      ok: false,
      message: "Salle complète (6/6)",
    });

    // Returning player keeps their seat even when the 6-player room is full.
    expect(joinRoom(room, "Other", "tok-5")).toEqual({ ok: true, playerId: "p5" });

    // Host transfer and lowest-seat reuse work in larger rooms.
    leaveRoom(room, "p1");
    expect(room.hostId).toBe("p2");
    expect(lobbyView(room, "p2").canStart).toBe(false);
    expect(joinRoom(room, "Joueur 7", "tok-7")).toEqual({ ok: true, playerId: "p1" });
    expect(lobbyView(room, "p2").canStart).toBe(true);
  });

  it("fills 32 seats and refuses a 33rd player with Salle complète (32/32)", () => {
    const room = createRoom(code, "J1", "tok-1", 32);
    for (let seat = 2; seat <= 32; seat += 1) {
      expect(joinRoom(room, `J${seat}`, `tok-${seat}`)).toEqual({ ok: true, playerId: `p${seat}` });
    }
    const view = lobbyView(room, "p32");
    expect(view.maxPlayers).toBe(32);
    expect(view.players).toHaveLength(32);
    expect(view.you.location).toBe("mill");
    expect(lobbyView(room, "p1").canStart).toBe(true);
    expect(joinRoom(room, "J33", "tok-33")).toEqual({
      ok: false,
      message: "Salle complète (32/32)",
    });
  });

  it("rejects out-of-range capacities in createRoom", () => {
    expect(() => createRoom(code, "Alice", "tok-1", 3)).toThrow();
    expect(() => createRoom(code, "Alice", "tok-1", 33)).toThrow();
    expect(() => createRoom(code, "Alice", "tok-1", 4.5)).toThrow();
  });
});
