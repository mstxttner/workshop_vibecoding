// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderRound } from "../../src/client/round-ui";
import type { RoundHandlers } from "../../src/client/round-ui";
import type {
  DayView,
  HidingView,
  HuntView,
  PublicPlayer,
  Role,
  VerdictView,
  You,
} from "../../src/shared/protocol";

function makePlayers(): PublicPlayer[] {
  const names = ["Alice", "Bruno", "Chloe", "Dario"];
  return names.map((name, i) => ({
    id: `p${i + 1}`,
    name,
    seat: i + 1,
    connected: true,
    alive: true,
    isHost: i === 0,
    location: null,
  }));
}

function makeYou(id: string, role: Role, alive = true): You {
  return { id, role, alive, location: "well" };
}

function hidingView(overrides: Partial<HidingView> = {}): HidingView {
  return {
    phase: "hiding",
    code: "KXQR",
    you: makeYou("p2", "villager"),
    players: makePlayers(),
    canSkip: false,
    yourHidingSpot: null,
    hiddenCount: 1,
    ...overrides,
  };
}

function huntView(overrides: Partial<HuntView> = {}): HuntView {
  return {
    phase: "hunt",
    code: "KXQR",
    you: makeYou("p1", "werewolf"),
    players: makePlayers(),
    canSkip: false,
    hidingSpots: [
      { playerId: "p1", location: "well" },
      { playerId: "p2", location: "well" },
      { playerId: "p3", location: "forge" },
      { playerId: "p4", location: "chapel" },
    ],
    ...overrides,
  };
}

// Chloe was killed at the forge; Alice is the werewolf.
function dayView(overrides: Partial<DayView> = {}): DayView {
  const players = makePlayers();
  players[2]!.alive = false;
  return {
    phase: "day",
    code: "KXQR",
    you: makeYou("p2", "villager"),
    players,
    canSkip: false,
    victimId: "p3",
    bodyLocation: "forge",
    clues: { yourHidingSpot: "well", sharedWith: ["p1"], sawLeave: "p1", witnessed: null },
    voteDelayMs: 0,
    votesCast: 0,
    votersTotal: 3,
    yourVote: null,
    ...overrides,
  };
}

function verdictView(overrides: Partial<VerdictView> = {}): VerdictView {
  const players = makePlayers();
  players[2]!.alive = false;
  return {
    phase: "verdict",
    code: "KXQR",
    you: makeYou("p2", "villager"),
    players,
    canSkip: false,
    outcome: "villagers",
    eliminatedId: "p1",
    victimId: "p3",
    bodyLocation: "forge",
    roles: [
      { playerId: "p1", role: "werewolf" },
      { playerId: "p2", role: "villager" },
      { playerId: "p3", role: "villager" },
      { playerId: "p4", role: "villager" },
    ],
    nightLocations: [
      { playerId: "p1", location: "well" },
      { playerId: "p2", location: "well" },
      { playerId: "p3", location: "forge" },
      { playerId: "p4", location: "chapel" },
    ],
    votes: [
      { voterId: "p1", targetId: "p2" },
      { voterId: "p2", targetId: "p1" },
      { voterId: "p4", targetId: null },
    ],
    ...overrides,
  };
}

let container: HTMLElement;
let handlers: RoundHandlers;

beforeEach(() => {
  container = document.createElement("div");
  handlers = { onHide: vi.fn(), onHunt: vi.fn(), onVote: vi.fn(), onSkip: vi.fn() };
});

it("displays the discussion countdown and enables voting when it reaches zero", () => {
  vi.useFakeTimers();
  try {
    const view = { ...dayView(), voteDelayMs: 60_000 };
    renderRound(container, view, handlers);
    const vote = buttons().find(({ textContent }) => textContent === "Voter contre Alice");
    expect(vote?.disabled).toBe(true);
    expect(container.textContent).toContain("Vote dans 1:00");

    vi.advanceTimersByTime(59_999);
    expect(vote?.disabled).toBe(true);
    expect(container.textContent).toContain("Vote dans 0:01");

    vi.advanceTimersByTime(1);
    expect(vote?.disabled).toBe(false);
    expect(container.textContent).not.toContain("Vote dans");
    vote?.click();
    expect(handlers.onVote).toHaveBeenCalledWith("p1");
  } finally {
    vi.useRealTimers();
  }
});

function buttons(): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll("button"));
}

function buttonTexts(): string[] {
  return buttons().map((b) => b.textContent ?? "");
}

function button(text: string): HTMLButtonElement {
  const found = buttons().find((b) => b.textContent === text);
  if (!found) throw new Error(`No button "${text}", got: ${buttonTexts().join(" | ")}`);
  return found;
}

describe("role banner and skip button", () => {
  it("shows the role banner in every phase", () => {
    renderRound(container, hidingView({ you: makeYou("p1", "werewolf") }), handlers);
    expect(container.textContent).toContain("Tu es le loup-garou.");
    renderRound(container, hidingView(), handlers);
    expect(container.textContent).toContain("Tu es villageois·e.");
  });

  it("replaces the previous content on each render", () => {
    renderRound(container, hidingView(), handlers);
    renderRound(container, hidingView(), handlers);
    expect(container.querySelectorAll(".role-banner")).toHaveLength(1);
  });

  it("shows the skip button only when canSkip is true", () => {
    renderRound(container, hidingView({ canSkip: false }), handlers);
    expect(buttonTexts()).not.toContain("Passer les joueurs absents");
    renderRound(container, hidingView({ canSkip: true }), handlers);
    button("Passer les joueurs absents").click();
    expect(handlers.onSkip).toHaveBeenCalledTimes(1);
  });
});

describe("hiding panel", () => {
  it("offers the four locations and sends the chosen one", () => {
    renderRound(container, hidingView(), handlers);
    expect(buttonTexts()).toEqual(["Puits", "Forge", "Chapelle", "Moulin"]);
    button("Forge").click();
    expect(handlers.onHide).toHaveBeenCalledWith("forge");
  });

  it("shows the progress", () => {
    renderRound(container, hidingView({ hiddenCount: 3 }), handlers);
    expect(container.textContent).toContain("3/4 joueurs cachés");
  });

  it("scales hiding progress to the configured number of players", () => {
    const players10: PublicPlayer[] = Array.from({ length: 10 }, (_, index) => ({
      id: `p${index + 1}`,
      name: `Joueur ${index + 1}`,
      seat: index + 1,
      connected: true,
      alive: true,
      isHost: index === 0,
      location: null,
    }));
    renderRound(container, hidingView({ players: players10, hiddenCount: 7 }), handlers);
    expect(container.textContent).toContain("7/10 joueurs cachés");
  });

  it("disables the buttons once you have picked", () => {
    renderRound(container, hidingView({ yourHidingSpot: "chapel" }), handlers);
    expect(container.textContent).toContain("Tu te caches : Chapelle.");
    // Review of lot X: check the four buttons exist before checking their state.
    expect(buttons().map((b) => b.textContent)).toEqual(["Puits", "Forge", "Chapelle", "Moulin"]);
    expect(buttons().every((b) => b.disabled)).toBe(true);
  });
});

describe("hunt panel", () => {
  it("shows the werewolf every hiding spot and one kill button per other player", () => {
    renderRound(container, huntView(), handlers);
    expect(container.textContent).toContain("Bruno se cache : Puits");
    expect(container.textContent).toContain("Chloe se cache : Forge");
    expect(container.textContent).toContain("Dario se cache : Chapelle");
    expect(buttonTexts()).toEqual(["Dévorer Bruno", "Dévorer Chloe", "Dévorer Dario"]);
    button("Dévorer Chloe").click();
    expect(handlers.onHunt).toHaveBeenCalledWith("p3");
  });

  it("makes villagers wait, with nothing to click and no hiding spots", () => {
    const view = huntView({ you: makeYou("p2", "villager"), hidingSpots: null });
    renderRound(container, view, handlers);
    expect(container.textContent).toContain("La nuit est tombée. Le loup rôde...");
    expect(buttons()).toHaveLength(0);
    expect(container.textContent).not.toContain("se cache");
  });
});

describe("day panel", () => {
  it("announces the body and describes your clues", () => {
    renderRound(container, dayView(), handlers);
    expect(container.textContent).toContain("Chloe a été retrouvé·e mort·e à la Forge.");
    expect(container.textContent).toContain("Cette nuit, au Puits, tu étais avec Alice.");
    expect(container.textContent).toContain("Alice est parti·e pendant la nuit.");
    expect(container.textContent).toContain("0/3 votes");
  });

  it("offers a vote button for each living player except yourself", () => {
    renderRound(container, dayView(), handlers);
    // Bruno is you, Chloe is dead.
    expect(buttonTexts()).toEqual(["Voter contre Alice", "Voter contre Dario"]);
    button("Voter contre Dario").click();
    expect(handlers.onVote).toHaveBeenCalledWith("p4");
  });

  it("disables every vote button once you voted", () => {
    renderRound(container, dayView({ yourVote: "p4", votesCast: 1 }), handlers);
    expect(container.textContent).toContain("Tu as voté contre Dario.");
    expect(container.textContent).toContain("1/3 votes");
    expect(buttons()).toHaveLength(2);
    expect(buttons().every((b) => b.disabled)).toBe(true);
  });

  it("gives the dead a silent view without vote buttons", () => {
    const view = dayView({ you: makeYou("p3", "villager", false), clues: null });
    renderRound(container, view, handlers);
    expect(container.textContent).toContain("Tu es mort·e. Tu regardes en silence.");
    expect(container.textContent).toContain("Chloe a été retrouvé·e mort·e à la Forge.");
    expect(buttons()).toHaveLength(0);
  });

  it("shows the skip button next to the vote when allowed", () => {
    renderRound(container, dayView({ canSkip: true }), handlers);
    button("Passer les joueurs absents").click();
    expect(handlers.onSkip).toHaveBeenCalledTimes(1);
  });

  it("shows a movement hint during the day for living players only", () => {
    const hint = "Clique sur un lieu pour te déplacer.";

    renderRound(container, dayView(), handlers);
    expect(container.textContent).toContain(hint);

    renderRound(container, dayView({ yourVote: "p4", votesCast: 1 }), handlers);
    expect(container.textContent).toContain(hint);

    const deadDay = dayView({ you: makeYou("p3", "villager", false), clues: null });
    renderRound(container, deadDay, handlers);
    expect(container.textContent).not.toContain(hint);

    for (const otherView of [
      hidingView(),
      huntView(),
      huntView({ you: makeYou("p2", "villager"), hidingSpots: null }),
      verdictView(),
    ]) {
      renderRound(container, otherView, handlers);
      expect(container.textContent).not.toContain(hint);
    }
  });
});

describe("verdict panel", () => {
  it("shows the outcome and who was eliminated", () => {
    renderRound(container, verdictView(), handlers);
    expect(container.textContent).toContain("Les villageois ont gagné !");
    expect(container.textContent).toContain("Alice a été éliminé·e.");
  });

  it("shows the draw banner and nobody eliminated", () => {
    renderRound(container, verdictView({ outcome: "draw", eliminatedId: null }), handlers);
    expect(container.textContent).toContain("Égalité. La partie se termine sans élimination.");
    expect(container.textContent).not.toContain("a été éliminé·e");
  });

  it("shows the werewolf win", () => {
    renderRound(container, verdictView({ outcome: "werewolf", eliminatedId: "p4" }), handlers);
    expect(container.textContent).toContain("Le loup-garou a gagné !");
  });

  it("reveals roles, night locations and votes, abstention included", () => {
    renderRound(container, verdictView(), handlers);
    const text = container.textContent ?? "";
    // Review of lot X: every reveal line, not just two of them.
    const lines = [...container.querySelectorAll(".reveal-line")].map((li) => li.textContent);
    expect(lines).toEqual([
      "Alice : loup-garou, nuit : Puits",
      "Bruno : villageois·e, nuit : Puits",
      "Chloe : villageois·e, nuit : Forge",
      "Dario : villageois·e, nuit : Chapelle",
    ]);
    expect(text).toContain("Alice a voté contre Bruno.");
    expect(text).toContain("Bruno a voté contre Alice.");
    expect(text).toContain("Dario s'est abstenu·e.");
    expect(text).toContain("Chloe a été dévoré·e à la Forge.");
    expect(buttons()).toHaveLength(0);
  });
});

describe("player names are free text", () => {
  const evil = "<img src=x onerror=alert(1)>";

  it("renders a hostile name as text in every panel", () => {
    const players = makePlayers();
    players[3]!.name = evil;
    const views = [
      hidingView({ players }),
      huntView({ players }),
      dayView({ players: players.map((p, i) => (i === 2 ? { ...p, alive: false } : p)) }),
      verdictView({ players }),
    ];
    for (const view of views) {
      renderRound(container, view, handlers);
      expect(container.querySelector("img")).toBeNull();
      if (view.phase !== "hiding") expect(container.textContent).toContain(evil);
    }
  });
});

describe("two players with the same name (review of lot X)", () => {
  it("adds the seat number so vote and kill buttons can be told apart", () => {
    const players = makePlayers();
    players[2]!.name = "Alice"; // p3 is also called Alice
    renderRound(container, dayView({ players: players.map((p, i) => (i === 3 ? { ...p, alive: false } : p)) }), handlers);
    const labels = buttons().map((b) => b.textContent);
    expect(labels).toContain("Voter contre Alice (place 1)");
    expect(labels).toContain("Voter contre Alice (place 3)");
    renderRound(container, huntView({ players }), handlers);
    expect(buttons().map((b) => b.textContent)).toContain("Dévorer Alice (place 3)");
  });
});
