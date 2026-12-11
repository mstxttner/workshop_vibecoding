// Standalone demo driving the 3D village square with fake PlayerView fixtures.
// Run `npx vite` and open `/scene-demo.html` to test without a server.

import { LOCATION_LABELS, type LocationId } from "../../shared/locations";
import type {
  DayView,
  HidingView,
  HuntView,
  LobbyView,
  Phase,
  PlayerView,
  PublicPlayer,
  VerdictView,
} from "../../shared/protocol";
import { createVillageScene } from "./index";

type DemoPresetKey = Phase | "crowded";

interface DemoPreset {
  key: DemoPresetKey;
  label: string;
  description: string;
  buildView(youLocation: LocationId): PlayerView;
}

function makePlayers(
  locations: [
    PublicPlayer["location"],
    PublicPlayer["location"],
    PublicPlayer["location"],
    PublicPlayer["location"],
  ],
  alive: [boolean, boolean, boolean, boolean] = [true, true, true, true],
): PublicPlayer[] {
  const names = ["Alice", "Bruno", "Chloe", "Dario"];
  return names.map((name, i) => ({
    id: `p${i + 1}`,
    name,
    seat: i + 1,
    connected: true,
    alive: alive[i],
    isHost: i === 0,
    location: locations[i],
  }));
}

const PRESETS: DemoPreset[] = [
  {
    key: "lobby",
    label: "Salon",
    description: "Salon : les quatre joueurs attendent à leur place de départ.",
    buildView(): LobbyView {
      return {
        phase: "lobby",
        code: "DEMO",
        maxPlayers: 4,
        you: { id: "p2", role: null, alive: true, location: "forge" },
        players: makePlayers(["well", "forge", "chapel", "mill"]),
        canSkip: false,
        canStart: true,
      };
    },
  },
  {
    key: "hiding",
    label: "Nuit : cachette",
    description: "Nuit (cachette) : seul ton personnage (Bruno) est visible. Clique un lieu pour te cacher.",
    buildView(youLocation): HidingView {
      return {
        phase: "hiding",
        code: "DEMO",
        you: { id: "p2", role: "villager", alive: true, location: youLocation },
        players: makePlayers([null, youLocation, null, null]),
        canSkip: false,
        yourHidingSpot: youLocation,
        hiddenCount: 2,
      };
    },
  },
  {
    key: "hunt",
    label: "Nuit : chasse",
    description: "Nuit (chasse) : éclairage nocturne, les autres joueurs restent invisibles.",
    buildView(youLocation): HuntView {
      return {
        phase: "hunt",
        code: "DEMO",
        you: { id: "p2", role: "villager", alive: true, location: youLocation },
        players: makePlayers([null, youLocation, null, null]),
        canSkip: false,
        hidingSpots: null,
      };
    },
  },
  {
    key: "day",
    label: "Jour",
    description: "Aube froide : Chloe repose à la Forge. Clique un lieu pour déplacer Bruno.",
    buildView(youLocation): DayView {
      return {
        phase: "day",
        code: "DEMO",
        you: { id: "p2", role: "villager", alive: true, location: youLocation },
        players: makePlayers(["well", youLocation, "forge", "mill"], [true, true, false, true]),
        canSkip: false,
        victimId: "p3",
        bodyLocation: "forge",
        clues: {
          yourHidingSpot: "well",
          sharedWith: ["p1"],
          sawLeave: "p1",
          witnessed: null,
        },
        voteDelayMs: 0,
        votesCast: 1,
        votersTotal: 3,
        yourVote: null,
      };
    },
  },
  {
    key: "verdict",
    label: "Verdict",
    description: "Verdict : même lumière d'aube, victime allongée à la Forge.",
    buildView(youLocation): VerdictView {
      return {
        phase: "verdict",
        code: "DEMO",
        you: { id: "p2", role: "villager", alive: true, location: youLocation },
        players: makePlayers(["well", youLocation, "forge", "mill"], [true, true, false, true]),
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
          { voterId: "p1", targetId: "p4" },
          { voterId: "p2", targetId: "p1" },
          { voterId: "p4", targetId: "p1" },
        ],
      };
    },
  },
  {
    key: "crowded",
    label: "4 au Puits",
    description: "Test de placement : les quatre personnages réunis au Puits sans se chevaucher.",
    buildView(): DayView {
      return {
        phase: "day",
        code: "DEMO",
        you: { id: "p2", role: "villager", alive: true, location: "well" },
        players: makePlayers(["well", "well", "well", "well"], [true, true, false, true]),
        canSkip: false,
        victimId: "p3",
        bodyLocation: "well",
        clues: null,
        voteDelayMs: 0,
        votesCast: 0,
        votersTotal: 3,
        yourVote: null,
      };
    },
  },
];

const container = document.getElementById("scene-container");
const buttonsRoot = document.getElementById("phase-buttons");
const statusEl = document.getElementById("status");

if (!container || !buttonsRoot || !statusEl) {
  throw new Error("Missing demo DOM elements.");
}

let activePreset: DemoPreset = PRESETS[0];
let brunoLocation: LocationId = "forge";
const buttons = new Map<DemoPresetKey, HTMLButtonElement>();

function renderCurrent(note?: string): void {
  const view = activePreset.buildView(brunoLocation);
  scene.update(view);
  statusEl!.textContent = note ?? activePreset.description;

  for (const [key, btn] of buttons.entries()) {
    btn.setAttribute("aria-pressed", String(key === activePreset.key));
  }
}

const scene = createVillageScene(container, {
  onLocationClick(location) {
    const label = LOCATION_LABELS[location];
    if (activePreset.key === "hiding" || activePreset.key === "day") {
      brunoLocation = location;
      renderCurrent(`Bruno se déplace vers : ${label}.`);
    } else {
      statusEl!.textContent = `Clic détecté sur : ${label} (${activePreset.label}).`;
    }
  },
});

for (const preset of PRESETS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = preset.label;
  btn.addEventListener("click", () => {
    activePreset = preset;
    renderCurrent();
  });
  buttons.set(preset.key, btn);
  buttonsRoot.appendChild(btn);
}

renderCurrent();

window.addEventListener("beforeunload", () => {
  scene.dispose();
});
