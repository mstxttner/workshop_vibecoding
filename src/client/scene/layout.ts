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

// Four landmarks arranged around the centre of the village square.
const LOCATION_POSITIONS: Record<LocationId, Vec3> = {
  well: { x: -4.2, y: 0, z: -3.0 },
  forge: { x: 4.2, y: 0, z: -3.0 },
  chapel: { x: -4.2, y: 0, z: 3.0 },
  mill: { x: 4.2, y: 0, z: 3.0 },
};

// Offsets around a landmark, placed toward the camera (+z) and sides so
// up to four figures never overlap each other or hide behind a building.
const SLOT_OFFSETS: readonly Vec3[] = [
  { x: -1.1, y: 0, z: 1.75 },
  { x: 1.1, y: 0, z: 1.75 },
  { x: -2.0, y: 0, z: 0.55 },
  { x: 2.0, y: 0, z: 0.55 },
];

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
  backgroundHex: 0x060b1a,
  fogHex: 0x060b1a,
  ambientHex: 0x203563,
  ambientIntensity: 0.45,
  directionalHex: 0x628be0,
  directionalIntensity: 0.5,
  pointLightScale: 1.35,
};

const LOBBY_LIGHTING: LightingPreset = {
  mode: "lobby",
  backgroundHex: 0x0c1733,
  fogHex: 0x0c1733,
  ambientHex: 0x3b5998,
  ambientIntensity: 0.75,
  directionalHex: 0x89b4fa,
  directionalIntensity: 0.8,
  pointLightScale: 1.0,
};

const DAWN_LIGHTING: LightingPreset = {
  mode: "dawn",
  backgroundHex: 0x243b5c,
  fogHex: 0x243b5c,
  ambientHex: 0x9bb8e0,
  ambientIntensity: 1.15,
  directionalHex: 0xdbeafe,
  directionalIntensity: 1.35,
  pointLightScale: 0.55,
};

export function locationPosition(id: LocationId): Vec3 {
  const pos = LOCATION_POSITIONS[id];
  return { x: pos.x, y: pos.y, z: pos.z };
}

export function slotOffset(offsetIndex: number): Vec3 {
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

    const offsetIndex = counts[location] ?? 0;
    counts[location] = offsetIndex + 1;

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
