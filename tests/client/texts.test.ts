import { describe, expect, it } from "vitest";
import { describeClues, outcomeText, roleName, roleText } from "../../src/client/texts";
import type { Clues, PublicPlayer } from "../../src/shared/protocol";

function player(id: string, name: string, seat: number): PublicPlayer {
  return { id, name, seat, connected: true, alive: true, isHost: seat === 1, location: null };
}

const players: PublicPlayer[] = [
  player("p1", "Alice", 1),
  player("p2", "Bruno", 2),
  player("p3", "Chloe", 3),
  player("p4", "Dario", 4),
];

describe("roleText", () => {
  it("tells the werewolf and the villagers who they are", () => {
    expect(roleText("werewolf")).toBe("Tu es le loup-garou.");
    expect(roleText("villager")).toBe("Tu es villageois·e.");
  });
});

describe("roleName", () => {
  it("gives a short label for the reveal", () => {
    expect(roleName("werewolf")).toBe("loup-garou");
    expect(roleName("villager")).toBe("villageois·e");
  });
});

describe("outcomeText", () => {
  it("has one banner per outcome", () => {
    expect(outcomeText("villagers")).toBe("Les villageois ont gagné !");
    expect(outcomeText("werewolf")).toBe("Le loup-garou a gagné !");
    expect(outcomeText("draw")).toBe("Égalité. La partie se termine sans élimination.");
  });
});

describe("describeClues", () => {
  it("says you were alone", () => {
    const clues: Clues = { yourHidingSpot: "chapel", sharedWith: [], sawLeave: null, witnessed: null };
    expect(describeClues(clues, players)).toEqual(["Tu étais seul·e cette nuit (Chapelle)."]);
  });

  // RULES.md example: Bruno hid at the well with Alice, who left; Dario alone at the chapel.
  it("tells Bruno he was with Alice and that she left", () => {
    const clues: Clues = { yourHidingSpot: "well", sharedWith: ["p1"], sawLeave: "p1", witnessed: null };
    expect(describeClues(clues, players)).toEqual([
      "Cette nuit, au Puits, tu étais avec Alice.",
      "Alice est parti·e pendant la nuit.",
    ]);
  });

  it("lists several companions", () => {
    const clues: Clues = { yourHidingSpot: "forge", sharedWith: ["p1", "p3"], sawLeave: null, witnessed: null };
    expect(describeClues(clues, players)).toEqual(["Cette nuit, à la Forge, tu étais avec Alice et Chloe."]);
  });

  it("tells a witness who the werewolf is", () => {
    const clues: Clues = { yourHidingSpot: "mill", sharedWith: ["p1", "p3"], sawLeave: null, witnessed: "p1" };
    expect(describeClues(clues, players)).toContain("Tu as vu Alice tuer la victime !");
  });

  it("falls back to a neutral word for an unknown id", () => {
    const clues: Clues = { yourHidingSpot: "well", sharedWith: ["p9"], sawLeave: null, witnessed: null };
    expect(describeClues(clues, players)).toEqual(["Cette nuit, au Puits, tu étais avec un joueur inconnu."]);
  });
});
