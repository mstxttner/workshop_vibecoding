// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { MESSAGES } from "../../src/shared/messages";
import type { LobbyView, PublicPlayer } from "../../src/shared/protocol";
import { renderHome, renderLobby, showError } from "../../src/client/lobby";

function makePlayer(overrides: Partial<PublicPlayer> & Pick<PublicPlayer, "id" | "name" | "seat">): PublicPlayer {
  return {
    connected: true,
    alive: true,
    isHost: false,
    location: "well",
    ...overrides,
  };
}

function makeLobbyView(overrides: Partial<LobbyView> = {}): LobbyView {
  const players: PublicPlayer[] = [
    makePlayer({ id: "p1", name: "Alice", seat: 1, isHost: true, location: "well" }),
    makePlayer({ id: "p2", name: "Bruno", seat: 2, location: "forge" }),
    makePlayer({ id: "p3", name: "Chloe", seat: 3, location: "chapel" }),
    makePlayer({ id: "p4", name: "Dario", seat: 4, location: "mill" }),
  ];

  return {
    phase: "lobby",
    code: "KXQR",
    maxPlayers: 4,
    you: { id: "p1", role: null, alive: true, location: "well" },
    players,
    canSkip: false,
    canStart: true,
    ...overrides,
  };
}

describe("lobby UI", () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.replaceChildren(container);
  });

  it("shows the room code, all four players, the host marker and (toi)", () => {
    const view = makeLobbyView({
      you: { id: "p2", role: null, alive: true, location: "forge" },
      canStart: false,
    });

    renderLobby(container, view, { onStart: vi.fn() });

    expect(container.textContent).toContain("KXQR");
    expect(container.textContent).toContain("Alice");
    expect(container.textContent).toContain("Bruno");
    expect(container.textContent).toContain("Chloe");
    expect(container.textContent).toContain("Dario");

    const seats = Array.from(container.querySelectorAll("[data-seat]"));
    expect(seats).toHaveLength(4);
    expect(seats[0].textContent).toContain("Alice");
    expect(seats[0].textContent).toContain("Hôte");
    expect(seats[1].textContent).toContain("Bruno");
    expect(seats[1].textContent).toContain("(toi)");
    expect(seats[0].textContent).not.toContain("(toi)");
  });

  it("shows one Place libre when three players are seated", () => {
    const view = makeLobbyView({
      players: [
        makePlayer({ id: "p1", name: "Alice", seat: 1, isHost: true, location: "well" }),
        makePlayer({ id: "p2", name: "Bruno", seat: 2, location: "forge" }),
        makePlayer({ id: "p3", name: "Chloe", seat: 3, location: "chapel" }),
      ],
      canStart: false,
    });

    renderLobby(container, view, { onStart: vi.fn() });

    const seats = Array.from(container.querySelectorAll("[data-seat]"));
    expect(seats).toHaveLength(4);
    const emptySeats = seats.filter((seat) => seat.textContent?.includes("Place libre"));
    expect(emptySeats).toHaveLength(1);
  });

  it("shows the start button only to the host and disables it when canStart is false", () => {
    const onStart = vi.fn();

    // Non-host player: no start button.
    const guestView = makeLobbyView({
      you: { id: "p2", role: null, alive: true, location: "forge" },
      canStart: false,
    });
    renderLobby(container, guestView, { onStart });
    expect(container.querySelector("[data-action='start']")).toBeNull();

    // Host when room is not full yet: button exists and is disabled.
    const hostNotReadyView = makeLobbyView({
      you: { id: "p1", role: null, alive: true, location: "well" },
      canStart: false,
    });
    renderLobby(container, hostNotReadyView, { onStart });
    const disabledButton = container.querySelector<HTMLButtonElement>("[data-action='start']");
    expect(disabledButton).not.toBeNull();
    expect(disabledButton?.textContent).toContain("Lancer la partie");
    expect(disabledButton?.disabled).toBe(true);
    disabledButton?.click();
    expect(onStart).not.toHaveBeenCalled();
  });

  it("calls onStart when the host clicks the enabled start button", () => {
    const onStart = vi.fn();
    const view = makeLobbyView({ canStart: true });

    renderLobby(container, view, { onStart });

    const startButton = container.querySelector<HTMLButtonElement>("[data-action='start']");
    expect(startButton).not.toBeNull();
    expect(startButton?.disabled).toBe(false);

    startButton?.click();
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("renders player names as plain text, never as HTML", () => {
    const maliciousName = "<img src=x onerror=alert(1)>";
    const view = makeLobbyView({
      players: [
        makePlayer({ id: "p1", name: maliciousName, seat: 1, isHost: true, location: "well" }),
      ],
      canStart: false,
    });

    renderLobby(container, view, { onStart: vi.fn() });

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain(maliciousName);
  });

  it("displays server error messages clearly", () => {
    renderHome(container, { onCreate: vi.fn(), onJoin: vi.fn() });

    showError(container, MESSAGES.roomFull);

    const alert = container.querySelector<HTMLElement>("[role='alert']");
    expect(alert).not.toBeNull();
    expect(alert?.hidden).toBe(false);
    expect(alert?.textContent).toBe("Salle complète (4/4)");
  });

  it("upper-cases the room code before calling onJoin", () => {
    const onCreate = vi.fn();
    const onJoin = vi.fn();

    renderHome(container, { onCreate, onJoin });

    const joinForm = container.querySelector<HTMLFormElement>("[data-form='join']");
    const codeInput = joinForm?.querySelector<HTMLInputElement>("input[name='code']");
    const nameInput = joinForm?.querySelector<HTMLInputElement>("input[name='name']");

    expect(joinForm).not.toBeNull();
    expect(codeInput).not.toBeNull();
    expect(nameInput).not.toBeNull();

    codeInput!.value = " kxqr ";
    nameInput!.value = " Bruno ";
    joinForm!.dispatchEvent(new Event("submit", { cancelable: true }));

    expect(onJoin).toHaveBeenCalledTimes(1);
    expect(onJoin).toHaveBeenCalledWith("KXQR", "Bruno");
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("calls onCreate with the trimmed player name and default capacity 4", () => {
    const onCreate = vi.fn();
    const onJoin = vi.fn();

    renderHome(container, { onCreate, onJoin });

    const createForm = container.querySelector<HTMLFormElement>("[data-form='create']");
    const nameInput = createForm?.querySelector<HTMLInputElement>("input[name='name']");
    const capacityInput = createForm?.querySelector<HTMLInputElement>("input[name='maxPlayers']");

    expect(createForm).not.toBeNull();
    expect(nameInput).not.toBeNull();
    expect(capacityInput).not.toBeNull();
    expect(capacityInput?.value).toBe("4");
    expect(capacityInput?.min).toBe("4");
    expect(capacityInput?.max).toBe("32");

    nameInput!.value = " Alice ";
    createForm!.dispatchEvent(new Event("submit", { cancelable: true }));

    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledWith("Alice", 4);
    expect(onJoin).not.toHaveBeenCalled();
  });

  it("lets the host choose a lobby capacity between 4 and 32 on creation", () => {
    const onCreate = vi.fn();
    renderHome(container, { onCreate, onJoin: vi.fn() });

    const createForm = container.querySelector<HTMLFormElement>("[data-form='create']");
    const nameInput = createForm?.querySelector<HTMLInputElement>("input[name='name']");
    const capacityInput = createForm?.querySelector<HTMLInputElement>("input[name='maxPlayers']");

    nameInput!.value = "Alice";
    capacityInput!.value = "12";
    createForm!.dispatchEvent(new Event("submit", { cancelable: true }));

    expect(onCreate).toHaveBeenCalledWith("Alice", 12);
  });

  it("renders configured maxPlayers count, seats and start hint for larger lobbies up to 32", () => {
    const view = makeLobbyView({
      maxPlayers: 8,
      players: [
        makePlayer({ id: "p1", name: "Alice", seat: 1, isHost: true, location: "well" }),
        makePlayer({ id: "p2", name: "Bruno", seat: 2, location: "forge" }),
        makePlayer({ id: "p3", name: "Chloe", seat: 3, location: "chapel" }),
      ],
      canStart: false,
    });

    renderLobby(container, view, { onStart: vi.fn() });

    expect(container.textContent).toContain("Joueurs (3/8)");
    expect(container.textContent).toContain("Il faut 8 joueurs pour lancer la partie.");
    const seats = Array.from(container.querySelectorAll("[data-seat]"));
    expect(seats).toHaveLength(8);
    expect(seats.filter((seat) => seat.textContent?.includes("Place libre"))).toHaveLength(5);

    const players32 = Array.from({ length: 32 }, (_, index) =>
      makePlayer({
        id: `p${index + 1}`,
        name: `Joueur ${index + 1}`,
        seat: index + 1,
        isHost: index === 0,
      }),
    );
    renderLobby(
      container,
      makeLobbyView({ maxPlayers: 32, players: players32, canStart: true }),
      { onStart: vi.fn() },
    );
    expect(container.textContent).toContain("Joueurs (32/32)");
    expect(container.querySelectorAll("[data-seat]")).toHaveLength(32);
    expect(container.textContent).toContain("Joueur 32");
  });
});
