// French texts of the round, as pure functions (no DOM, easy to test).

import { LOCATION_LABELS } from "../shared/locations";
import type { LocationId } from "../shared/locations";
import type { Clues, Outcome, PlayerId, PublicPlayer, Role } from "../shared/protocol";

// "au Puits", "à la Forge"...
const LOCATION_PLACES: Record<LocationId, string> = {
  well: "au Puits",
  forge: "à la Forge",
  chapel: "à la Chapelle",
  mill: "au Moulin",
};

export function placeText(location: LocationId): string {
  return LOCATION_PLACES[location];
}

export function roleText(role: Role): string {
  return role === "werewolf" ? "Tu es le loup-garou." : "Tu es villageois·e.";
}

// Short label used in the final reveal.
export function roleName(role: Role): string {
  return role === "werewolf" ? "loup-garou" : "villageois·e";
}

export function outcomeText(outcome: Outcome): string {
  if (outcome === "villagers") return "Les villageois ont gagné !";
  if (outcome === "werewolf") return "Le loup-garou a gagné !";
  return "Égalité. La partie se termine sans élimination.";
}

// The name to show. Two players may pick the same name: then the seat
// number is added so the buttons can be told apart.
export function playerName(players: PublicPlayer[], id: PlayerId): string {
  const player = players.find((p) => p.id === id);
  if (!player) return "un joueur inconnu";
  const sameName = players.filter((p) => p.name === player.name).length;
  return sameName > 1 ? `${player.name} (place ${player.seat})` : player.name;
}

// "Alice", "Alice et Chloe", "Alice, Chloe et Dario".
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}`;
}

// One French sentence per clue the player learned at dawn.
export function describeClues(clues: Clues, players: PublicPlayer[]): string[] {
  const sentences: string[] = [];

  if (clues.sharedWith.length === 0) {
    sentences.push(`Tu étais seul·e cette nuit (${LOCATION_LABELS[clues.yourHidingSpot]}).`);
  } else {
    const names = clues.sharedWith.map((id) => playerName(players, id));
    sentences.push(`Cette nuit, ${placeText(clues.yourHidingSpot)}, tu étais avec ${joinNames(names)}.`);
  }

  if (clues.sawLeave !== null) {
    sentences.push(`${playerName(players, clues.sawLeave)} est parti·e pendant la nuit.`);
  }
  if (clues.witnessed !== null) {
    sentences.push(`Tu as vu ${playerName(players, clues.witnessed)} tuer la victime !`);
  }
  return sentences;
}
