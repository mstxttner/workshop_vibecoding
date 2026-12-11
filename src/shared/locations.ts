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
