// Pure layout and visibility rules for the 3D village square (no Three.js).
// Keeping these decisions here lets Vitest verify what is drawn in each phase
// without starting WebGL.

import type { LocationId } from "../../shared/locations";
import type { Phase, PlayerId, PlayerView } from "../../shared/protocol";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CharacterSlot {
  playerId: PlayerId;
  name: string;
  seat: number;
  connected: boolean;
  location: LocationId;
  offsetIndex: number;
  isYou: boolean;
  lying: boolean;
}

export interface LightingPreset {
  mode: "lobby" | "night" | "dawn";
  backgroundHex: number;
  fogHex: number;
  ambientHex: number;
  ambientIntensity: number;
  directionalHex: number;
  directionalIntensity: number;
  pointLightScale: number;
}

export type SceneHit =
  | { kind: "location"; locationId: LocationId }
  | { kind: "player"; playerId: PlayerId };

// Four landmarks arranged in a diamond around the village square so no building
// or floating label visually blocks another landmark or its characters.
const LOCATION_POSITIONS: Record<LocationId, Vec3> = {
  well: { x: 0, y: 0, z: 4.1 },
  forge: { x: 5.5, y: 0, z: -0.4 },
  chapel: { x: -5.5, y: 0, z: -0.4 },
  mill: { x: 0, y: 0, z: -4.8 },
};

// Offsets around a landmark for living characters, placed toward the camera (+z)
// and sides so up to four figures never overlap each other or hide behind a building.
const SLOT_OFFSETS: readonly Vec3[] = [
  { x: -1.3, y: 0, z: 1.55 },
  { x: 1.3, y: 0, z: 1.55 },
  { x: -2.05, y: 0, z: 0.35 },
  { x: 2.05, y: 0, z: 0.35 },
];

// Dedicated fixed slot for the victim's body in front of the landmark so it
// never shifts when survivors arrive or leave the same location.
export const BODY_SLOT_INDEX = -1;
const BODY_SLOT_OFFSET: Vec3 = { x: 0, y: 0, z: 2.25 };

// Camera orbit constants shared between the 3D scene and pure layout tests.
export const CAMERA_ELEVATION_RAD = 0.72; // ~41 degrees above the horizon
export const CAMERA_MAX_SWAY_RAD = 0.12;

// Character label badge dimensions (world units) and heights above ground.
// The body label sits lower so it never overlaps standing labels behind it.
export const CHARACTER_LABEL_SIZE = { width: 1.85, height: 0.45 } as const;
const STANDING_LABEL_Y = 1.65;
const BODY_LABEL_Y = 0.72;

// Fixed high-contrast colours per seat (1 to 4) on a dark blue square.
export const SEAT_COLORS: readonly number[] = [
  0xe6a23c, // seat 1: warm amber
  0x4ecdc4, // seat 2: teal
  0xe86a7b, // seat 3: coral
  0xa78bfa, // seat 4: lavender
];

export const VICTIM_COLOR = 0x737d8c;

const NIGHT_LIGHTING: LightingPreset = {
  mode: "night",
  backgroundHex: 0x060c1d,
  fogHex: 0x060c1d,
  ambientHex: 0x2c467a,
  ambientIntensity: 0.65,
  directionalHex: 0x7aa2f7,
  directionalIntensity: 0.65,
  pointLightScale: 1.4,
};

const LOBBY_LIGHTING: LightingPreset = {
  mode: "lobby",
  backgroundHex: 0x0e1b3a,
  fogHex: 0x0e1b3a,
  ambientHex: 0x4b6cb7,
  ambientIntensity: 0.95,
  directionalHex: 0x9ec5fe,
  directionalIntensity: 0.95,
  pointLightScale: 1.1,
};

const DAWN_LIGHTING: LightingPreset = {
  mode: "dawn",
  backgroundHex: 0x2a4569,
  fogHex: 0x2a4569,
  ambientHex: 0xb0c9eb,
  ambientIntensity: 1.35,
  directionalHex: 0xe6f0ff,
  directionalIntensity: 1.5,
  pointLightScale: 0.55,
};

export function locationPosition(id: LocationId): Vec3 {
  const pos = LOCATION_POSITIONS[id];
  return { x: pos.x, y: pos.y, z: pos.z };
}

export function slotOffset(offsetIndex: number): Vec3 {
  if (offsetIndex === BODY_SLOT_INDEX) {
    return { x: BODY_SLOT_OFFSET.x, y: BODY_SLOT_OFFSET.y, z: BODY_SLOT_OFFSET.z };
  }
  if (offsetIndex >= 0 && offsetIndex < SLOT_OFFSETS.length) {
    const offset = SLOT_OFFSETS[offsetIndex];
    return { x: offset.x, y: offset.y, z: offset.z };
  }
  const angle = (offsetIndex * Math.PI) / 3;
  return {
    x: Number((Math.cos(angle) * 2.5).toFixed(2)),
    y: 0,
    z: Number((Math.sin(angle) * 2.5).toFixed(2)),
  };
}

export function characterPosition(location: LocationId, offsetIndex: number): Vec3 {
  const base = locationPosition(location);
  const offset = slotOffset(offsetIndex);
  return {
    x: base.x + offset.x,
    y: base.y + offset.y,
    z: base.z + offset.z,
  };
}

// Local offset of a character's floating name label above its ground position.
export function labelOffset(lying: boolean): Vec3 {
  return { x: 0, y: lying ? BODY_LABEL_Y : STANDING_LABEL_Y, z: 0 };
}

// World position of a character's floating name label.
export function labelPosition(
  slot: Pick<CharacterSlot, "location" | "offsetIndex" | "lying">,
): Vec3 {
  const pos = characterPosition(slot.location, slot.offsetIndex);
  const offset = labelOffset(slot.lying);
  return {
    x: pos.x + offset.x,
    y: pos.y + offset.y,
    z: pos.z + offset.z,
  };
}

export function seatColor(seat: number): number {
  const index = Math.abs(seat - 1) % SEAT_COLORS.length;
  return SEAT_COLORS[index];
}

export function lightingFor(phase: Phase): LightingPreset {
  if (phase === "hiding" || phase === "hunt") {
    return { ...NIGHT_LIGHTING };
  }
  if (phase === "day" || phase === "verdict") {
    return { ...DAWN_LIGHTING };
  }
  return { ...LOBBY_LIGHTING };
}

// Decide which characters should be drawn and where, strictly from PlayerView.
// Players with a null location are omitted (hiding/hunt secrecy).
export function characterSlots(view: PlayerView): CharacterSlot[] {
  const sortedPlayers = [...view.players].sort((a, b) => a.seat - b.seat);
  const counts: Partial<Record<LocationId, number>> = {};
  const slots: CharacterSlot[] = [];

  for (const player of sortedPlayers) {
    const isVictim =
      (view.phase === "day" || view.phase === "verdict") && player.id === view.victimId;
    const location = isVictim ? view.bodyLocation : player.location;
    if (location === null) {
      continue;
    }

    let offsetIndex: number;
    if (isVictim) {
      offsetIndex = BODY_SLOT_INDEX;
    } else {
      offsetIndex = counts[location] ?? 0;
      counts[location] = offsetIndex + 1;
    }

    slots.push({
      playerId: player.id,
      name: player.name,
      seat: player.seat,
      connected: player.connected,
      location,
      offsetIndex,
      isYou: player.id === view.you.id,
      lying: isVictim,
    });
  }

  return slots;
}

// Resolve a raycast hit (either a landmark or a character) to the location
// it stands at in the current view. A character with a null location is not clickable.
export function resolveHitLocation(
  hit: SceneHit | null,
  view: PlayerView | null,
): LocationId | null {
  if (!hit) {
    return null;
  }
  if (hit.kind === "location") {
    return hit.locationId;
  }
  if (!view) {
    return null;
  }
  const slot = characterSlots(view).find((s) => s.playerId === hit.playerId);
  return slot ? slot.location : null;
}
