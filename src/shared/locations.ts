// The four night locations around the village square (see RULES.md).

export const LOCATION_IDS = ["well", "forge", "chapel", "mill"] as const;

export type LocationId = (typeof LOCATION_IDS)[number];

// Labels shown to the players, in French.
export const LOCATION_LABELS: Record<LocationId, string> = {
  well: "Puits",
  forge: "Forge",
  chapel: "Chapelle",
  mill: "Moulin",
};

export function isLocationId(value: unknown): value is LocationId {
  return typeof value === "string" && (LOCATION_IDS as readonly string[]).includes(value);
}

// Seat 1 -> well, 2 -> forge, 3 -> chapel, 4 -> mill, wrapping evenly for seats 5..32.
export function locationForSeat(seat: number): LocationId {
  const index = (((seat - 1) % LOCATION_IDS.length) + LOCATION_IDS.length) % LOCATION_IDS.length;
  return LOCATION_IDS[index];
}
