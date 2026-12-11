import { describe, expect, it } from "vitest";
import { LOCATION_IDS, type LocationId } from "../../../src/shared/locations";
import type {
  DayView,
  HidingView,
  HuntView,
  LobbyView,
  PublicPlayer,
  VerdictView,
} from "../../../src/shared/protocol";
import {
  BODY_SLOT_INDEX,
  CAMERA_ELEVATION_RAD,
  CAMERA_FOV_DEG,
  CAMERA_LOOK_TARGET,
  CAMERA_MAX_SWAY_RAD,
  CHARACTER_LABEL_SIZE,
  cameraDistanceForViewport,
  characterPosition,
  characterLabelIds,
  characterSlots,
  labelPosition,
  lightingFor,
  locationPosition,
  resolveHitLocation,
  seatColor,
  slotOffset,
} from "../../../src/client/scene/layout";

function makePlayers(
  locations: [PublicPlayer["location"], PublicPlayer["location"], PublicPlayer["location"], PublicPlayer["location"]],
  aliveFlags: [boolean, boolean, boolean, boolean] = [true, true, true, true],
): PublicPlayer[] {
  const names = ["Alice", "Bruno", "Chloe", "Dario"];
  return names.map((name, i) => ({
    id: `p${i + 1}`,
    name,
    seat: i + 1,
    connected: true,
    alive: aliveFlags[i],
    isHost: i === 0,
    location: locations[i],
  }));
}

describe("scene layout", () => {
  it("gives distinct positions to all four locations", () => {
    const positions = LOCATION_IDS.map((id) => locationPosition(id));
    const keys = new Set(positions.map((p) => `${p.x},${p.y},${p.z}`));
    expect(keys.size).toBe(LOCATION_IDS.length);
  });

  it("shows only your own character during hiding and hunt", () => {
    const hidingView: HidingView = {
      phase: "hiding",
      code: "ABCD",
      you: { id: "p2", role: "villager", alive: true, location: "forge" },
      players: makePlayers([null, "forge", null, null]),
      canSkip: false,
      yourHidingSpot: "forge",
      hiddenCount: 1,
    };

    const hidingSlots = characterSlots(hidingView);
    expect(hidingSlots).toHaveLength(1);
    expect(hidingSlots[0]).toMatchObject({
      playerId: "p2",
      location: "forge",
      offsetIndex: 0,
      isYou: true,
      lying: false,
    });

    // Even the werewolf only gets their own PublicPlayer.location during hunt;
    // HuntView.hidingSpots must not leak extra 3D characters on the square.
    const huntView: HuntView = {
      phase: "hunt",
      code: "ABCD",
      you: { id: "p1", role: "werewolf", alive: true, location: "well" },
      players: makePlayers(["well", null, null, null]),
      canSkip: false,
      hidingSpots: [
        { playerId: "p1", location: "well" },
        { playerId: "p2", location: "well" },
        { playerId: "p3", location: "forge" },
        { playerId: "p4", location: "chapel" },
      ],
    };

    const huntSlots = characterSlots(huntView);
    expect(huntSlots).toHaveLength(1);
    expect(huntSlots[0]).toMatchObject({
      playerId: "p1",
      location: "well",
      offsetIndex: 0,
      isYou: true,
      lying: false,
    });
  });

  it("shows all living players at their location and the victim lying at bodyLocation during day and verdict", () => {
    const dayView: DayView = {
      phase: "day",
      code: "ABCD",
      you: { id: "p2", role: "villager", alive: true, location: "forge" },
      players: makePlayers(["well", "forge", "chapel", "mill"], [true, true, false, true]),
      canSkip: false,
      victimId: "p3",
      bodyLocation: "chapel",
      clues: {
        yourHidingSpot: "well",
        sharedWith: ["p1"],
        sawLeave: "p1",
        witnessed: null,
      },
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    };

    const daySlots = characterSlots(dayView);
    expect(daySlots).toHaveLength(4);
    expect(daySlots.find((s) => s.playerId === "p1")).toMatchObject({
      location: "well",
      isYou: false,
      lying: false,
    });
    expect(daySlots.find((s) => s.playerId === "p2")).toMatchObject({
      location: "forge",
      isYou: true,
      lying: false,
    });
    expect(daySlots.find((s) => s.playerId === "p3")).toMatchObject({
      location: "chapel",
      isYou: false,
      lying: true,
    });
    expect(daySlots.find((s) => s.playerId === "p4")).toMatchObject({
      location: "mill",
      isYou: false,
      lying: false,
    });

    const verdictView: VerdictView = {
      phase: "verdict",
      code: "ABCD",
      you: { id: "p2", role: "villager", alive: true, location: "forge" },
      players: makePlayers(["well", "forge", "chapel", "mill"], [true, true, false, true]),
      canSkip: false,
      outcome: "villagers",
      eliminatedId: "p1",
      victimId: "p3",
      bodyLocation: "chapel",
      roles: [
        { playerId: "p1", role: "werewolf" },
        { playerId: "p2", role: "villager" },
        { playerId: "p3", role: "villager" },
        { playerId: "p4", role: "villager" },
      ],
      nightLocations: [
        { playerId: "p1", location: "well" },
        { playerId: "p2", location: "well" },
        { playerId: "p3", location: "chapel" },
        { playerId: "p4", location: "mill" },
      ],
      votes: [
        { voterId: "p1", targetId: "p4" },
        { voterId: "p2", targetId: "p1" },
        { voterId: "p4", targetId: "p1" },
      ],
    };

    const verdictSlots = characterSlots(verdictView);
    expect(verdictSlots).toHaveLength(4);
    // Only the night victim lies down; the voted-out player stays standing.
    expect(verdictSlots.find((s) => s.playerId === "p3")?.lying).toBe(true);
    expect(verdictSlots.find((s) => s.playerId === "p1")?.lying).toBe(false);
  });

  it("gives four distinct offsets when four players share one location", () => {
    const lobbyView: LobbyView = {
      phase: "lobby",
      code: "ABCD",
      maxPlayers: 4,
      you: { id: "p1", role: null, alive: true, location: "well" },
      players: makePlayers(["well", "well", "well", "well"]),
      canSkip: false,
      canStart: true,
    };

    const slots = characterSlots(lobbyView);
    expect(slots).toHaveLength(4);
    expect(slots.map((s) => s.offsetIndex).sort()).toEqual([0, 1, 2, 3]);

    const offsets = slots.map((s) => slotOffset(s.offsetIndex));
    const offsetKeys = new Set(offsets.map((o) => `${o.x},${o.y},${o.z}`));
    expect(offsetKeys.size).toBe(4);

    const worldPositions = slots.map((s) => characterPosition(s.location, s.offsetIndex));
    const worldKeys = new Set(worldPositions.map((p) => `${p.x},${p.y},${p.z}`));
    expect(worldKeys.size).toBe(4);
  });

  it("keeps the victim body at fixed coordinates when survivors arrive or leave", () => {
    const buildDay = (
      locations: [LocationId, LocationId, LocationId, LocationId],
    ): DayView => ({
      phase: "day",
      code: "ABCD",
      you: { id: "p2", role: "villager", alive: true, location: locations[1] },
      players: makePlayers(locations, [true, true, false, true]),
      canSkip: false,
      victimId: "p3",
      bodyLocation: "forge",
      clues: null,
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    });

    const bodyPos = (view: DayView) => {
      const slot = characterSlots(view).find((s) => s.playerId === "p3");
      expect(slot?.lying).toBe(true);
      return characterPosition(slot!.location, slot!.offsetIndex);
    };

    const withBrunoAtForge = bodyPos(buildDay(["well", "forge", "forge", "mill"]));
    const aloneAtForge = bodyPos(buildDay(["well", "chapel", "forge", "mill"]));
    const allAtForge = bodyPos(buildDay(["forge", "forge", "forge", "forge"]));

    expect(aloneAtForge).toEqual(withBrunoAtForge);
    expect(allAtForge).toEqual(withBrunoAtForge);

    // Body must also not collide with any survivor sharing the same location.
    const crowdedSlots = characterSlots(buildDay(["forge", "forge", "forge", "forge"]));
    const crowdedPositions = crowdedSlots.map((s) => characterPosition(s.location, s.offsetIndex));
    const uniquePositions = new Set(crowdedPositions.map((p) => `${p.x},${p.y},${p.z}`));
    expect(uniquePositions.size).toBe(4);
  });

  it("draws nothing for players with a null location", () => {
    const hidingView: HidingView = {
      phase: "hiding",
      code: "ABCD",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players: makePlayers([null, null, null, null]),
      canSkip: false,
      yourHidingSpot: null,
      hiddenCount: 0,
    };

    expect(characterSlots(hidingView)).toEqual([]);
  });

  it("uses dark night lighting for hiding/hunt and brighter cold dawn lighting for day/verdict", () => {
    const hiding = lightingFor("hiding");
    const hunt = lightingFor("hunt");
    const day = lightingFor("day");
    const verdict = lightingFor("verdict");
    const lobby = lightingFor("lobby");

    expect(hiding).toEqual(hunt);
    expect(hiding.mode).toBe("night");

    expect(day).toEqual(verdict);
    expect(day.mode).toBe("dawn");

    expect(day.ambientIntensity).toBeGreaterThan(hiding.ambientIntensity);
    expect(day.directionalIntensity).toBeGreaterThan(hiding.directionalIntensity);
    expect(lobby.mode).toBe("lobby");
  });

  it("assigns four distinct colours to the four seats", () => {
    const colors = [1, 2, 3, 4].map((seat) => seatColor(seat));
    expect(new Set(colors).size).toBe(4);
  });

  it("maps landmark and character hits to the clicked location (null location is not clickable)", () => {
    const dayView: DayView = {
      phase: "day",
      code: "ABCD",
      you: { id: "p2", role: "villager", alive: true, location: "forge" },
      players: makePlayers(["well", "forge", "chapel", "mill"], [true, true, false, true]),
      canSkip: false,
      victimId: "p3",
      bodyLocation: "chapel",
      clues: null,
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    };

    const hidingView: HidingView = {
      phase: "hiding",
      code: "ABCD",
      you: { id: "p2", role: "villager", alive: true, location: "forge" },
      players: makePlayers([null, "forge", null, null]),
      canSkip: false,
      yourHidingSpot: "forge",
      hiddenCount: 1,
    };

    expect(resolveHitLocation({ kind: "location", locationId: "well" }, null)).toBe("well");
    expect(resolveHitLocation({ kind: "player", playerId: "p2" }, dayView)).toBe("forge");
    expect(resolveHitLocation({ kind: "player", playerId: "p3" }, dayView)).toBe("chapel");
    expect(resolveHitLocation({ kind: "player", playerId: "p1" }, hidingView)).toBeNull();
    expect(resolveHitLocation({ kind: "player", playerId: "p2" }, hidingView)).toBe("forge");
    expect(resolveHitLocation({ kind: "player", playerId: "unknown" }, dayView)).toBeNull();
    expect(resolveHitLocation({ kind: "player", playerId: "p2" }, null)).toBeNull();
    expect(resolveHitLocation(null, dayView)).toBeNull();
  });

  it("keeps all four character labels well separated when four characters share one location", () => {
    const millWithBody: DayView = {
      phase: "day",
      code: "ABCD",
      you: { id: "p2", role: "villager", alive: true, location: "mill" },
      players: makePlayers(["mill", "mill", "mill", "mill"], [true, true, false, true]),
      canSkip: false,
      victimId: "p3",
      bodyLocation: "mill",
      clues: null,
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 3,
      yourVote: null,
    };

    const wellLobby: LobbyView = {
      phase: "lobby",
      code: "ABCD",
      maxPlayers: 4,
      you: { id: "p1", role: null, alive: true, location: "well" },
      players: makePlayers(["well", "well", "well", "well"]),
      canSkip: false,
      canStart: true,
    };

    const assertLabelsSeparated = (slots: ReturnType<typeof characterSlots>) => {
      expect(slots).toHaveLength(4);
      const labels = slots.map((slot) => labelPosition(slot));
      const sways = [-CAMERA_MAX_SWAY_RAD, 0, CAMERA_MAX_SWAY_RAD];
      const cosE = Math.cos(CAMERA_ELEVATION_RAD);
      const sinE = Math.sin(CAMERA_ELEVATION_RAD);

      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i];
          const b = labels[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dz = a.z - b.z;

          // Screen-independent 3D distance in world units.
          const dist3d = Math.hypot(dx, dy, dz);
          expect(dist3d).toBeGreaterThanOrEqual(1.2);

          // Projected onto the camera's right (u) and up (v) world axes across the full sway:
          // at least one axis must clear the label badge size plus margin.
          for (const sway of sways) {
            const cosS = Math.cos(sway);
            const sinS = Math.sin(sway);
            const du = Math.abs(dx * cosS - dz * sinS);
            const dv = Math.abs(-dx * sinE * sinS + dy * cosE - dz * sinE * cosS);
            const clearHorizontally = du >= CHARACTER_LABEL_SIZE.width + 0.15;
            const clearVertically = dv >= CHARACTER_LABEL_SIZE.height + 0.15;
            expect(clearHorizontally || clearVertically).toBe(true);
          }
        }
      }
    };

    const millSlots = characterSlots(millWithBody);
    assertLabelsSeparated(millSlots);
    const bodyLabel = labelPosition(millSlots.find((s) => s.lying)!);
    const standingLabel = labelPosition(millSlots.find((s) => !s.lying)!);
    expect(bodyLabel.y).toBeLessThan(standingLabel.y);

    assertLabelsSeparated(characterSlots(wellLobby));
  });

  it("frames all location slots and labels across 390x1000, 390x844 and 1280x800 viewports", () => {
    const viewports: [number, number][] = [
      [390, 1000],
      [390, 844],
      [1280, 800],
    ];

    const distances = viewports.map(([w, h]) => cameraDistanceForViewport(w, h));
    // Narrower aspect ratios must pull the camera further back so outer Forge/Chapel slots fit.
    expect(distances[0]).toBeGreaterThan(distances[1]);
    expect(distances[1]).toBeGreaterThan(distances[2]);
    // Desktop 1280x800 should stay close enough that the village fills the viewport nicely.
    expect(distances[2]).toBeLessThanOrEqual(24);

    const tanHalfVFov = Math.tan((CAMERA_FOV_DEG * Math.PI) / 360);
    const cosE = Math.cos(CAMERA_ELEVATION_RAD);
    const sinE = Math.sin(CAMERA_ELEVATION_RAD);
    const sways = [-CAMERA_MAX_SWAY_RAD, 0, CAMERA_MAX_SWAY_RAD];
    const slotIndices = [0, 1, 2, 3, BODY_SLOT_INDEX];

    for (const [width, height] of viewports) {
      const distance = cameraDistanceForViewport(width, height);
      const tanHalfHFov = tanHalfVFov * (width / height);

      for (const sway of sways) {
        const cosS = Math.cos(sway);
        const sinS = Math.sin(sway);
        // Camera forward, right, and up unit vectors for this orbit angle.
        const fx = -cosE * sinS;
        const fy = -sinE;
        const fz = -cosE * cosS;
        const rx = cosS;
        const rz = -sinS;
        const ux = -sinE * sinS;
        const uy = cosE;
        const uz = -sinE * cosS;

        for (const loc of LOCATION_IDS) {
          for (const offsetIndex of slotIndices) {
            const lying = offsetIndex === BODY_SLOT_INDEX;
            const badge = labelPosition({ location: loc, offsetIndex, lying });
            const vx = badge.x - CAMERA_LOOK_TARGET.x;
            const vy = badge.y - CAMERA_LOOK_TARGET.y;
            const vz = badge.z - CAMERA_LOOK_TARGET.z;

            const depth = distance + (vx * fx + vy * fy + vz * fz);
            expect(depth).toBeGreaterThan(0);

            const halfW = CHARACTER_LABEL_SIZE.width / 2;
            const halfH = CHARACTER_LABEL_SIZE.height / 2;
            const ndcX = (Math.abs(vx * rx + vz * rz) + halfW) / (depth * tanHalfHFov);
            const ndcY = (Math.abs(vx * ux + vy * uy + vz * uz) + halfH) / (depth * tanHalfVFov);

            expect(ndcX).toBeLessThanOrEqual(1);
            expect(ndcY).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it("places 32 players across the four locations or all at one location with distinct positions and disambiguated labels", () => {
    const players32: PublicPlayer[] = Array.from({ length: 32 }, (_, index) => ({
      id: `p${index + 1}`,
      name: index < 2 ? "Alice" : `Joueur ${index + 1}`,
      seat: index + 1,
      connected: true,
      alive: index !== 31,
      isHost: index === 0,
      location: LOCATION_IDS[index % LOCATION_IDS.length],
    }));

    const spreadDay: DayView = {
      phase: "day",
      code: "BIGR",
      you: { id: "p1", role: "villager", alive: true, location: "well" },
      players: players32,
      canSkip: false,
      victimId: "p32",
      bodyLocation: "mill",
      clues: null,
      voteDelayMs: 0,
      votesCast: 0,
      votersTotal: 31,
      yourVote: null,
    };

    const spreadSlots = characterSlots(spreadDay);
    expect(spreadSlots).toHaveLength(32);
    expect(characterLabelIds(spreadSlots, null)).toEqual(new Set(["p32"]));
    expect(characterLabelIds(spreadSlots, "p15")).toEqual(new Set(["p15"]));
    expect(characterLabelIds(spreadSlots, "p33")).toEqual(new Set(["p32"]));
    expect(characterLabelIds(spreadSlots.slice(0, 4), null)).toEqual(new Set(["p1", "p2", "p3", "p4"]));
    // Duplicate names remain usable in 3D labels via seat disambiguation.
    expect(spreadSlots.find((s) => s.playerId === "p1")?.name).toBe("Alice (place 1)");
    expect(spreadSlots.find((s) => s.playerId === "p2")?.name).toBe("Alice (place 2)");
    expect(spreadSlots.find((s) => s.playerId === "p3")?.name).toBe("Joueur 3");

    const spreadPositions = spreadSlots.map((s) => characterPosition(s.location, s.offsetIndex));
    expect(new Set(spreadPositions.map((p) => `${p.x},${p.y},${p.z}`)).size).toBe(32);

    // Every pair at spawn (8 per location) stays well clear of overlapping.
    for (let i = 0; i < spreadPositions.length; i += 1) {
      for (let j = i + 1; j < spreadPositions.length; j += 1) {
        const dist = Math.hypot(
          spreadPositions[i].x - spreadPositions[j].x,
          spreadPositions[i].z - spreadPositions[j].z,
        );
        expect(dist).toBeGreaterThanOrEqual(0.95);
      }
    }

    // Even when all 32 players gather at the same single landmark (31 living + 1 body),
    // every character gets a distinct, non-overlapping coordinate.
    const crowdedDay: DayView = {
      ...spreadDay,
      bodyLocation: "well",
      players: players32.map((player) => ({ ...player, location: "well" as const })),
    };
    const crowdedSlots = characterSlots(crowdedDay);
    expect(crowdedSlots).toHaveLength(32);
    const crowdedPositions = crowdedSlots.map((s) => characterPosition(s.location, s.offsetIndex));
    expect(new Set(crowdedPositions.map((p) => `${p.x},${p.y},${p.z}`)).size).toBe(32);
    for (let i = 0; i < crowdedPositions.length; i += 1) {
      for (let j = i + 1; j < crowdedPositions.length; j += 1) {
        const dist = Math.hypot(
          crowdedPositions[i].x - crowdedPositions[j].x,
          crowdedPositions[i].z - crowdedPositions[j].z,
        );
        expect(dist).toBeGreaterThanOrEqual(0.75);
      }
    }

    // Camera distance expands smoothly to frame 8-per-location (32-player spawn) as well.
    const dist4 = cameraDistanceForViewport(1280, 800);
    const dist8 = cameraDistanceForViewport(1280, 800, 8);
    expect(dist8).toBeGreaterThanOrEqual(dist4);
  });
});
