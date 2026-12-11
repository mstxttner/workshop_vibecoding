// The client application: wires a socket to the screens and the 3D village scene.
// The socket and scene factory are passed in, so tests can drive the app without WebGL.

import type { Socket } from "socket.io-client";
import { MESSAGES, isRoomFullMessage } from "../shared/messages";
import { EVENTS } from "../shared/protocol";
import type {
  ClientToServerEvents,
  PlayerView,
  ServerToClientEvents,
} from "../shared/protocol";
import { renderHome, renderLobby, showError } from "./lobby";
import { renderRound } from "./round-ui";
import { createVillageScene } from "./scene";
import type { SceneHandlers, VillageScene } from "./scene";
import { actionForLocationClick } from "./scene-actions";
import { clearSavedRoom, getSavedRoom, saveRoom } from "./session";

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type SceneFactory = (
  container: HTMLElement,
  handlers: SceneHandlers,
) => VillageScene;

// Shown while a reloaded tab asks for its seat back. No form here, so the
// player cannot create or join another room before the answer arrives.
function renderReconnecting(root: HTMLElement, code: string): void {
  root.replaceChildren();
  const message = document.createElement("p");
  message.className = "reconnecting";
  message.textContent = `Reconnexion à la salle ${code}...`;
  root.appendChild(message);
}

export function startApp(
  root: HTMLElement,
  socket: AppSocket,
  token: string,
  createScene: SceneFactory = createVillageScene,
): void {
  let inRoom = false;
  let rejoining = getSavedRoom() !== null;
  let waitingForServer = false;
  let disconnected = false;
  let currentView: PlayerView | null = null;
  let scene: VillageScene | null = null;
  let roundPanel: HTMLElement | null = null;
  let roundError: HTMLParagraphElement | null = null;
  let sceneFailed = false;
  let stopVoteCountdown: (() => void) | undefined;

  // Only one room action is sent at a time, and none while disconnected.
  function sendAction(send: () => void): void {
    if (waitingForServer || disconnected) return;
    waitingForServer = true;
    send();
  }

  function disposeScene(): void {
    stopVoteCountdown?.();
    stopVoteCountdown = undefined;
    if (scene) {
      scene.dispose();
      scene = null;
    }
    roundPanel = null;
    roundError = null;
    sceneFailed = false;
  }

  function mountRoundLayout(): HTMLElement {
    if (roundPanel) {
      return roundPanel;
    }

    const stage = document.createElement("div");
    stage.className = "village-stage";

    const sidebar = document.createElement("aside");
    sidebar.className = "round-sidebar";

    const errorBanner = document.createElement("p");
    errorBanner.className = "error-banner";
    errorBanner.setAttribute("role", "alert");
    errorBanner.setAttribute("aria-live", "polite");
    errorBanner.hidden = true;

    const panel = document.createElement("div");
    panel.className = "round-panel";

    sidebar.append(errorBanner, panel);
    root.replaceChildren(stage, sidebar);
    roundPanel = panel;
    roundError = errorBanner;

    if (!sceneFailed) {
      try {
        scene = createScene(stage, {
          onLocationClick: (location) => {
            if (!currentView) return;
            const action = actionForLocationClick(currentView, location);
            if (!action) return;
            sendAction(() => {
              if (action.event === EVENTS.client.hide) {
                socket.emit(EVENTS.client.hide, action.payload);
              } else {
                socket.emit(EVENTS.client.move, action.payload);
              }
            });
          },
        });
      } catch {
        sceneFailed = true;
        const notice = document.createElement("p");
        notice.className = "stage-fallback";
        notice.textContent = "La vue 3D n'est pas disponible sur ce navigateur.";
        stage.replaceChildren(notice);
      }
    }

    return panel;
  }

  function showHome(): void {
    disposeScene();
    inRoom = false;
    waitingForServer = false;
    disconnected = false;
    currentView = null;
    root.classList.remove("round-screen");
    renderHome(root, {
      onCreate: (name, maxPlayers) => {
        socket.emit(EVENTS.client.createRoom, { name, token, maxPlayers });
      },
      onJoin: (code, name) => {
        socket.emit(EVENTS.client.joinRoom, { code, name, token });
      },
    });
  }

  const saved = getSavedRoom();
  if (saved) {
    renderReconnecting(root, saved.code);
  } else {
    showHome();
  }

  socket.on("connect", () => {
    const room = getSavedRoom();
    if (room) {
      socket.emit(EVENTS.client.joinRoom, { code: room.code, name: room.name, token });
    }
  });

  socket.on(EVENTS.server.view, (view: PlayerView) => {
    currentView = view;
    inRoom = true;
    rejoining = false;
    waitingForServer = false;
    disconnected = false;
    const me = view.players.find((player) => player.id === view.you.id);
    if (me) {
      saveRoom(view.code, me.name);
    }
    root.classList.toggle("round-screen", view.phase !== "lobby");
    if (view.phase === "lobby") {
      disposeScene();
      renderLobby(root, view, {
        onStart: () => sendAction(() => socket.emit(EVENTS.client.startRound)),
      });
    } else {
      const panel = mountRoundLayout();
      if (roundError) {
        roundError.textContent = "";
        roundError.hidden = true;
      }
      scene?.update(view);
      stopVoteCountdown?.();
      stopVoteCountdown = renderRound(panel, view, {
        onHide: (location) => sendAction(() => socket.emit(EVENTS.client.hide, { location })),
        onHunt: (victimId) => sendAction(() => socket.emit(EVENTS.client.hunt, { victimId })),
        onVote: (targetId) => sendAction(() => socket.emit(EVENTS.client.vote, { targetId })),
        onSkip: () => sendAction(() => socket.emit(EVENTS.client.skip)),
      });
    }
  });

  socket.on(EVENTS.server.error, ({ message }) => {
    waitingForServer = false;
    const roomGone = message === MESSAGES.roomNotFound || isRoomFullMessage(message);
    if (rejoining || message === MESSAGES.seatTaken || (inRoom && roomGone)) {
      // The saved seat is gone or taken over: forget it and let the player start again.
      rejoining = false;
      clearSavedRoom();
      showHome();
    }
    showError(root, message);
  });

  socket.on("connect_error", () => {
    showError(root, "Impossible de joindre le serveur.");
  });

  socket.on("disconnect", (reason) => {
    disconnected = true;
    // The server already explained why it replaced this tab's connection.
    if (inRoom && reason !== "io server disconnect") {
      showError(root, "Connexion perdue, reconnexion en cours...");
    }
  });
}
