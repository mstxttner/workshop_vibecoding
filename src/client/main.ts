// Browser entry point: creates the Socket.IO client and starts the app.

import "./style.css";
import { io } from "socket.io-client";
import { startApp } from "./app";
import type { AppSocket } from "./app";
import { getToken } from "./session";

const app = document.getElementById("app");
if (!app) {
  throw new Error("Missing #app container in index.html");
}

const socket: AppSocket = io();
startApp(app, socket, getToken());
