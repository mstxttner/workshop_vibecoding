// Pure mapping from a 3D location click to the client event to emit.

import type { LocationId } from "../shared/locations";
import { EVENTS, type PlayerView } from "../shared/protocol";

export type LocationClickAction =
  | { event: typeof EVENTS.client.hide; payload: { location: LocationId } }
  | { event: typeof EVENTS.client.move; payload: { location: LocationId } };

export function actionForLocationClick(
  view: PlayerView,
  location: LocationId,
): LocationClickAction | null {
  if (view.phase === "hiding" && view.yourHidingSpot === null) {
    return { event: EVENTS.client.hide, payload: { location } };
  }
  if (view.phase === "day" && view.you.alive) {
    return { event: EVENTS.client.move, payload: { location } };
  }
  return null;
}
