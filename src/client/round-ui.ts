// The round panels (hiding, hunt, day, verdict) as plain DOM.
// Player names are free text: every name goes through textContent.

import { LOCATION_IDS, LOCATION_LABELS } from "../shared/locations";
import type { LocationId } from "../shared/locations";
import type { DayView, HidingView, HuntView, PlayerId, VerdictView } from "../shared/protocol";
import {
  placeText,
  describeClues,
  outcomeText,
  playerName,
  roleName,
  roleText,
} from "./texts";

export interface RoundHandlers {
  onHide(location: LocationId): void;
  onHunt(victimId: PlayerId): void;
  onVote(targetId: PlayerId): void;
  onSkip(): void;
}

type RoundView = HidingView | HuntView | DayView | VerdictView;
type StopCountdown = () => void;

function element(tag: string, className: string, text = ""): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function paragraph(text: string, className = "info"): HTMLElement {
  return element("p", className, text);
}

function button(text: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.className = "action";
  node.textContent = text;
  node.disabled = disabled;
  node.addEventListener("click", onClick);
  return node;
}

// Renders the panel for any non-lobby view into `container` (replacing its content).
export function renderRound(
  container: HTMLElement, view: RoundView, handlers: RoundHandlers,
): StopCountdown | undefined {
  container.replaceChildren();

  if (view.you.role !== null) {
    container.append(paragraph(roleText(view.you.role), "role-banner"));
  }

  let stopCountdown: StopCountdown | undefined;
  if (view.phase === "hiding") renderHiding(container, view, handlers);
  else if (view.phase === "hunt") renderHunt(container, view, handlers);
  else if (view.phase === "day") stopCountdown = renderDay(container, view, handlers);
  else renderVerdict(container, view);

  if (view.canSkip) {
    container.append(button("Passer les joueurs absents", false, () => handlers.onSkip()));
  }
  return stopCountdown;
}

function renderHiding(container: HTMLElement, view: HidingView, handlers: RoundHandlers): void {
  const alreadyPicked = view.yourHidingSpot !== null;
  container.append(paragraph("La nuit tombe. Où te caches-tu ?"));

  const list = element("div", "locations");
  for (const id of LOCATION_IDS) {
    list.append(button(LOCATION_LABELS[id], alreadyPicked, () => handlers.onHide(id)));
  }
  container.append(list);

  if (view.yourHidingSpot !== null) {
    container.append(paragraph(`Tu te caches : ${LOCATION_LABELS[view.yourHidingSpot]}.`));
  }
  container.append(paragraph(`${view.hiddenCount}/${view.players.length} joueurs cachés`, "progress"));
}

function renderHunt(container: HTMLElement, view: HuntView, handlers: RoundHandlers): void {
  if (view.hidingSpots === null) {
    container.append(paragraph("La nuit est tombée. Le loup rôde..."));
    return;
  }

  const spots = element("ul", "hiding-spots");
  for (const spot of view.hidingSpots) {
    const name = playerName(view.players, spot.playerId);
    spots.append(element("li", "hiding-spot", `${name} se cache : ${LOCATION_LABELS[spot.location]}`));
  }
  container.append(spots);

  const targets = element("div", "targets");
  for (const player of view.players) {
    if (player.id === view.you.id) continue;
    targets.append(button(`Dévorer ${playerName(view.players, player.id)}`, false, () => handlers.onHunt(player.id)));
  }
  container.append(targets);
}

function startVoteCountdown(
  countdown: HTMLElement, votes: HTMLElement, delayMs: number,
): StopCountdown {
  const voteOpensAt = Date.now() + delayMs;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  function update(): void {
    const remaining = voteOpensAt - Date.now();
    if (remaining <= 0) {
      countdown.remove();
      for (const vote of votes.querySelectorAll("button")) vote.disabled = false;
      return;
    }
    const seconds = Math.ceil(remaining / 1000);
    const minutes = Math.floor(seconds / 60);
    countdown.textContent = `Vote dans ${minutes}:${String(seconds % 60).padStart(2, "0")}`;
    timeout = setTimeout(update, remaining - (seconds - 1) * 1000);
  }

  update();
  return () => clearTimeout(timeout);
}

function renderDay(
  container: HTMLElement, view: DayView, handlers: RoundHandlers,
): StopCountdown | undefined {
  const victim = playerName(view.players, view.victimId);
  container.append(
    paragraph(`${victim} a été retrouvé·e mort·e ${placeText(view.bodyLocation)}.`, "body"),
  );

  if (view.clues === null) {
    container.append(paragraph("Tu es mort·e. Tu regardes en silence."));
  } else {
    const clues = element("ul", "clues");
    for (const sentence of describeClues(view.clues, view.players)) {
      clues.append(element("li", "clue", sentence));
    }
    container.append(clues);
  }

  if (view.votersTotal + 1 > 8) {
    container.append(paragraph("Survole ou touche un personnage pour afficher son nom.", "hint"));
  }

  let stopCountdown: StopCountdown | undefined;
  // The dead have no vote buttons; the living can move while discussing.
  if (view.you.alive) {
    container.append(paragraph("Clique sur un lieu pour te déplacer.", "hint"));
    const hasVoted = view.yourVote !== null;
    const countdown = !hasVoted && view.voteDelayMs > 0 ? paragraph("", "progress") : null;
    if (countdown) container.append(countdown);
    const votes = element("div", "votes");
    for (const player of view.players) {
      if (player.id === view.you.id || !player.alive) continue;
      votes.append(button(
        `Voter contre ${playerName(view.players, player.id)}`,
        hasVoted || countdown !== null,
        () => handlers.onVote(player.id),
      ));
    }
    container.append(votes);
    if (countdown) stopCountdown = startVoteCountdown(countdown, votes, view.voteDelayMs);

    if (view.yourVote !== null) {
      container.append(paragraph(`Tu as voté contre ${playerName(view.players, view.yourVote)}.`));
    }
  }
  container.append(paragraph(`${view.votesCast}/${view.votersTotal} votes`, "progress"));
  return stopCountdown;
}

function renderVerdict(container: HTMLElement, view: VerdictView): void {
  container.append(paragraph(outcomeText(view.outcome), "outcome"));

  if (view.eliminatedId !== null) {
    container.append(paragraph(`${playerName(view.players, view.eliminatedId)} a été éliminé·e.`));
  }

  const victim = playerName(view.players, view.victimId);
  container.append(paragraph(`${victim} a été dévoré·e ${placeText(view.bodyLocation)}.`));

  const reveal = element("ul", "reveal");
  for (const { playerId, role } of view.roles) {
    const name = playerName(view.players, playerId);
    const night = view.nightLocations.find((entry) => entry.playerId === playerId);
    const where = night ? LOCATION_LABELS[night.location] : "?";
    reveal.append(element("li", "reveal-line", `${name} : ${roleName(role)}, nuit : ${where}`));
  }
  container.append(reveal);

  const votes = element("ul", "vote-reveal");
  for (const { voterId, targetId } of view.votes) {
    const voter = playerName(view.players, voterId);
    const text =
      targetId === null
        ? `${voter} s'est abstenu·e.`
        : `${voter} a voté contre ${playerName(view.players, targetId)}.`;
    votes.append(element("li", "vote-line", text));
  }
  container.append(votes);
}
