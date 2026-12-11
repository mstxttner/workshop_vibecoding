// The client application: wires a socket to the screens.
// The socket is passed in, so tests can drive the app with a fake one.

import type { Socket } from "socket.io-client";
import { MESSAGES } from "../shared/messages";
import { EVENTS } from "../shared/protocol";
import type {
  ClientToServerEvents,
  PlayerView,
  ServerToClientEvents,
} from "../shared/protocol";
import { renderHome, renderInProgress, renderLobby, showError } from "./lobby";
import { clearSavedRoom, getSavedRoom, saveRoom } from "./session";

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

// Shown while a reloaded tab asks for its seat back. No form here, so the
// player cannot create or join another room before the answer arrives.
function renderReconnecting(root: HTMLElement, code: string): void {
  root.replaceChildren();
  const message = document.createElement("p");
  message.className = "reconnecting";
  message.textContent = `Reconnexion à la salle ${code}...`;
  root.appendChild(message);
}

export function startApp(root: HTMLElement, socket: AppSocket, token: string): void {
  let inRoom = false;
  let rejoining = getSavedRoom() !== null;

  function showHome(): void {
    inRoom = false;
    renderHome(root, {
      onCreate: (name) => {
        socket.emit(EVENTS.client.createRoom, { name, token });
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
    inRoom = true;
    rejoining = false;
    const me = view.players.find((player) => player.id === view.you.id);
    if (me) {
      saveRoom(view.code, me.name);
    }
    if (view.phase === "lobby") {
      renderLobby(root, view, {
        onStart: () => {
          socket.emit(EVENTS.client.startRound);
        },
      });
    } else {
      renderInProgress(root, view.code);
    }
  });

  socket.on(EVENTS.server.error, ({ message }) => {
    const roomGone = message === MESSAGES.roomNotFound || message === MESSAGES.roomFull;
    if (rejoining || (inRoom && roomGone)) {
      // The saved seat is gone: forget it and let the player start again.
      rejoining = false;
      clearSavedRoom();
      showHome();
    }
    showError(root, message);
  });

  socket.on("connect_error", () => {
    showError(root, "Impossible de joindre le serveur.");
  });

  socket.on("disconnect", () => {
    if (inRoom) {
      showError(root, "Connexion perdue, reconnexion en cours...");
    }
  });
}
