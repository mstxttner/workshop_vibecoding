// Browser entry point: wires the Socket.IO client to the pure lobby UI.

import "./style.css";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { MESSAGES } from "../shared/messages";
import { EVENTS } from "../shared/protocol";
import type {
  ClientToServerEvents,
  PlayerView,
  ServerToClientEvents,
} from "../shared/protocol";
import {
  renderHome,
  renderInProgress,
  renderLobby,
  showError,
} from "./lobby";
import { clearSavedRoom, getSavedRoom, getToken, saveRoom } from "./session";

const app = document.getElementById("app");
if (!app) {
  throw new Error("Missing #app container in index.html");
}
const root: HTMLElement = app;

const token = getToken();
const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();
let inRoom = false;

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

showHome();

socket.on("connect", () => {
  const saved = getSavedRoom();
  if (saved) {
    socket.emit(EVENTS.client.joinRoom, {
      code: saved.code,
      name: saved.name,
      token,
    });
  }
});

socket.on(EVENTS.server.view, (view: PlayerView) => {
  inRoom = true;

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
  if (!inRoom) {
    clearSavedRoom();
  } else if (
    message === MESSAGES.roomNotFound ||
    message === MESSAGES.roomFull
  ) {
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
