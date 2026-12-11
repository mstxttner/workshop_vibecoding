// Pure DOM rendering for the home screen and the configurable lobby.
// No socket code lives here so every view can be tested directly in jsdom.
// Every user-provided string is written with textContent (never innerHTML).

import { needPlayersMessage } from "../shared/messages";
import { DEFAULT_MAX_PLAYERS, MAX_PLAYERS, MIN_PLAYERS } from "../shared/protocol";
import type { LobbyView, PublicPlayer } from "../shared/protocol";

export interface HomeHandlers {
  onCreate: (name: string, maxPlayers: number) => void;
  onJoin: (code: string, name: string) => void;
}

export interface LobbyHandlers {
  onStart: () => void;
}

function createTextElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) {
    element.className = className;
  }
  return element;
}

function createErrorBanner(): HTMLParagraphElement {
  const banner = document.createElement("p");
  banner.className = "error-banner";
  banner.setAttribute("role", "alert");
  banner.setAttribute("aria-live", "polite");
  banner.hidden = true;
  return banner;
}

export function showError(container: HTMLElement, message: string): void {
  let banner = container.querySelector<HTMLElement>("[role='alert']");
  if (!banner) {
    banner = createErrorBanner();
    container.prepend(banner);
  }

  banner.textContent = message;
  banner.hidden = message.length === 0;
}

function createField(
  labelText: string,
  input: HTMLInputElement,
): HTMLLabelElement {
  const label = document.createElement("label");
  label.className = "field";
  label.append(createTextElement("span", labelText, "field-label"), input);
  return label;
}

function buildNameInput(placeholder: string): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "text";
  input.name = "name";
  input.maxLength = 16;
  input.autocomplete = "off";
  input.placeholder = placeholder;
  input.required = true;
  return input;
}

function buildCapacityInput(): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "number";
  input.name = "maxPlayers";
  input.min = String(MIN_PLAYERS);
  input.max = String(MAX_PLAYERS);
  input.step = "1";
  input.value = String(DEFAULT_MAX_PLAYERS);
  input.inputMode = "numeric";
  input.required = true;
  return input;
}

export function renderHome(
  container: HTMLElement,
  handlers: HomeHandlers,
): void {
  const screen = document.createElement("main");
  screen.className = "screen";

  const header = document.createElement("header");
  header.className = "screen-header";
  header.append(
    createTextElement("h1", "Loup Garou"),
    createTextElement(
      "p",
      "4 à 32 amis, une nuit au village, un seul loup-garou.",
      "subtitle",
    ),
  );

  const errorBanner = createErrorBanner();

  // Create room card
  const createCard = document.createElement("section");
  createCard.className = "card";
  createCard.append(createTextElement("h2", "Créer une salle"));

  const createForm = document.createElement("form");
  createForm.dataset.form = "create";
  const createNameInput = buildNameInput("Ex. Alice");
  const capacityInput = buildCapacityInput();
  const createButton = createTextElement(
    "button",
    "Créer une salle",
    "btn btn-primary",
  );
  createButton.type = "submit";
  createForm.append(
    createField("Ton nom", createNameInput),
    createField(`Nombre de joueurs (${MIN_PLAYERS} à ${MAX_PLAYERS})`, capacityInput),
    createButton,
  );
  createForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const rawCapacity = capacityInput.value.trim();
    const maxPlayers = rawCapacity === "" ? Number.NaN : Number(rawCapacity);
    handlers.onCreate(createNameInput.value.trim(), maxPlayers);
  });
  createCard.append(createForm);

  // Join room card
  const joinCard = document.createElement("section");
  joinCard.className = "card";
  joinCard.append(createTextElement("h2", "Rejoindre une salle"));

  const joinForm = document.createElement("form");
  joinForm.dataset.form = "join";
  const codeInput = document.createElement("input");
  codeInput.type = "text";
  codeInput.name = "code";
  codeInput.maxLength = 4;
  codeInput.autocomplete = "off";
  codeInput.placeholder = "Ex. KXQR";
  codeInput.className = "input-code";
  codeInput.required = true;

  const joinNameInput = buildNameInput("Ex. Bruno");
  const joinButton = createTextElement(
    "button",
    "Rejoindre la salle",
    "btn btn-secondary",
  );
  joinButton.type = "submit";
  joinForm.append(
    createField("Code de la salle", codeInput),
    createField("Ton nom", joinNameInput),
    joinButton,
  );
  joinForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    const name = joinNameInput.value.trim();
    handlers.onJoin(code, name);
  });
  joinCard.append(joinForm);

  const cards = document.createElement("div");
  cards.className = "cards";
  cards.append(createCard, joinCard);

  screen.append(header, errorBanner, cards);
  container.replaceChildren(screen);
}

function createSeatItem(
  seatNumber: number,
  player: PublicPlayer | undefined,
  yourId: string,
): HTMLLIElement {
  const item = document.createElement("li");
  item.dataset.seat = String(seatNumber);

  if (!player) {
    item.className = "seat seat-empty";
    item.append(
      createTextElement("span", `${seatNumber}`, "seat-number"),
      createTextElement("span", "Place libre", "seat-placeholder"),
    );
    return item;
  }

  const isYou = player.id === yourId;
  item.className = "seat seat-occupied";
  if (isYou) {
    item.classList.add("seat-you");
  }
  if (!player.connected) {
    item.classList.add("seat-offline");
  }

  const nameGroup = document.createElement("div");
  nameGroup.className = "seat-main";
  nameGroup.append(createTextElement("span", player.name, "seat-name"));
  if (isYou) {
    nameGroup.append(createTextElement("span", "(toi)", "seat-you-tag"));
  }

  const badges = document.createElement("div");
  badges.className = "seat-badges";
  if (player.isHost) {
    badges.append(createTextElement("span", "Hôte", "badge badge-host"));
  }
  if (!player.connected) {
    badges.append(createTextElement("span", "Hors ligne", "badge badge-offline"));
  }

  item.append(
    createTextElement("span", `${seatNumber}`, "seat-number"),
    nameGroup,
    badges,
  );
  return item;
}

export function renderLobby(
  container: HTMLElement,
  view: LobbyView,
  handlers: LobbyHandlers,
): void {
  const screen = document.createElement("main");
  screen.className = "screen";

  const header = document.createElement("header");
  header.className = "screen-header";
  header.append(createTextElement("h1", "Loup Garou"));

  const codeCard = document.createElement("section");
  codeCard.className = "card room-code-card";
  const codeValue = createTextElement("p", view.code, "room-code");
  codeValue.dataset.roomCode = view.code;
  codeCard.append(
    createTextElement("p", "Code de la salle", "room-code-label"),
    codeValue,
    createTextElement(
      "p",
      "Partage ce code à tes amis pour qu'ils rejoignent le village.",
      "hint",
    ),
  );

  const errorBanner = createErrorBanner();

  const seatsCard = document.createElement("section");
  seatsCard.className = "card";
  seatsCard.append(
    createTextElement(
      "h2",
      `Joueurs (${view.players.length}/${view.maxPlayers})`,
    ),
  );

  const list = document.createElement("ol");
  list.className = view.maxPlayers > DEFAULT_MAX_PLAYERS ? "seats seats-large" : "seats";
  for (let seat = 1; seat <= view.maxPlayers; seat += 1) {
    const player = view.players.find((entry) => entry.seat === seat);
    list.append(createSeatItem(seat, player, view.you.id));
  }
  seatsCard.append(list);

  const actions = document.createElement("div");
  actions.className = "lobby-actions";
  const me = view.players.find((entry) => entry.id === view.you.id);

  if (me?.isHost) {
    const startButton = createTextElement(
      "button",
      "Lancer la partie",
      "btn btn-primary",
    );
    startButton.type = "button";
    startButton.dataset.action = "start";
    startButton.disabled = !view.canStart;
    startButton.addEventListener("click", () => {
      if (!startButton.disabled) {
        handlers.onStart();
      }
    });
    actions.append(startButton);

    if (!view.canStart) {
      actions.append(
        createTextElement(
          "p",
          needPlayersMessage(view.maxPlayers),
          "hint",
        ),
      );
    }
  } else {
    actions.append(
      createTextElement("p", "En attente de l'hôte...", "waiting"),
    );
  }

  screen.append(header, codeCard, errorBanner, seatsCard, actions);
  container.replaceChildren(screen);
}
