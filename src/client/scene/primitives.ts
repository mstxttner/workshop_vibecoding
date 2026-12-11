// Low-poly 3D primitives for the village square, landmarks, characters and labels.
// Everything is built from Three.js basic geometries (boxes, cones, cylinders, spheres).

import * as THREE from "three";
import { LOCATION_IDS, LOCATION_LABELS, type LocationId } from "../../shared/locations";
import {
  CHARACTER_LABEL_SIZE,
  LANDMARK_LABEL_HEIGHTS,
  VICTIM_COLOR,
  labelOffset,
  locationPosition,
  seatColor,
  type CharacterSlot,
} from "./layout";

export interface LandmarkVisual {
  id: LocationId;
  group: THREE.Group;
  hoverRing: THREE.Mesh;
  label: THREE.Sprite;
  baseLights: { light: THREE.PointLight; baseIntensity: number; flicker?: boolean }[];
  millBlades?: THREE.Group;
}

export interface CharacterVisual {
  playerId: string;
  group: THREE.Group;
  youRing: THREE.Mesh | null;
  target: THREE.Vector3;
  // Track visual state so we only rebuild meshes when role/state/name changes.
  signature: string;
}

function flatMaterial(
  color: number,
  options: { emissive?: number; emissiveIntensity?: number; roughness?: number } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: options.roughness ?? 0.88,
    metalness: 0.05,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });
}

// Create a crisp text badge sprite rendered on an offscreen 2D canvas.
export function createLabelSprite(
  text: string,
  options: {
    bgColor?: string;
    borderColor?: string;
    textColor?: string;
    scaleX?: number;
    scaleY?: number;
  } = {},
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 80;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const bg = options.bgColor ?? "rgba(9, 16, 36, 0.84)";
    const border = options.borderColor ?? "rgba(147, 197, 253, 0.55)";
    const fg = options.textColor ?? "#f1f5f9";

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Rounded badge background
    const x = 10;
    const y = 12;
    const w = canvas.width - 20;
    const h = canvas.height - 24;
    const r = 16;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = border;
    ctx.stroke();

    ctx.font = "700 30px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = fg;
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1, w - 24);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });

  const sprite = new THREE.Sprite(material);
  sprite.scale.set(options.scaleX ?? 2.6, options.scaleY ?? 0.65, 1);
  sprite.renderOrder = 10;
  return sprite;
}

// Build the night village ground, central cobblestone circle, paths and border trees.
export function buildSquareEnvironment(): {
  group: THREE.Group;
  lights: { light: THREE.PointLight; baseIntensity: number }[];
} {
  const group = new THREE.Group();
  const lights: { light: THREE.PointLight; baseIntensity: number }[] = [];

  // Outer night earth plane
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(18, 24),
    flatMaterial(0x111c33, { roughness: 0.96 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  group.add(ground);

  // Central stone village plaza
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.25, 0.06, 12),
    flatMaterial(0x253554, { roughness: 0.92 }),
  );
  plaza.position.y = 0.01;
  group.add(plaza);

  // Small central street lamp post giving a warm focal anchor
  const lampPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.09, 2.1, 6),
    flatMaterial(0x1f2937),
  );
  lampPost.position.y = 1.05;
  group.add(lampPost);

  const lantern = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.34, 0.28),
    flatMaterial(0xfbbf24, { emissive: 0xf59e0b, emissiveIntensity: 1.4 }),
  );
  lantern.position.y = 2.2;
  group.add(lantern);

  const lanternCap = new THREE.Mesh(
    new THREE.ConeGeometry(0.26, 0.2, 4),
    flatMaterial(0x1e293b),
  );
  lanternCap.position.y = 2.46;
  lanternCap.rotation.y = Math.PI / 4;
  group.add(lanternCap);

  const centerLight = new THREE.PointLight(0xffb454, 4.5, 12, 1.6);
  centerLight.position.set(0, 2.25, 0);
  group.add(centerLight);
  lights.push({ light: centerLight, baseIntensity: 4.5 });

  // Stone paths connecting the centre to each of the four landmarks
  const pathMaterial = flatMaterial(0x1c2b47, { roughness: 0.95 });
  for (const id of LOCATION_IDS) {
    const pos = locationPosition(id);
    const length = Math.hypot(pos.x, pos.z);
    const angle = Math.atan2(pos.x, pos.z);
    const path = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.03, length), pathMaterial);
    path.position.set(pos.x / 2, 0.005, pos.z / 2);
    path.rotation.y = angle;
    group.add(path);
  }

  // Low-poly pine trees framing the outer rim of the square
  const treeCoords: [number, number, number][] = [
    [-8.6, -5.8, 1.15],
    [-7.4, -7.2, 0.9],
    [0.0, -7.8, 1.05],
    [7.6, -7.0, 1.1],
    [8.9, -5.2, 0.85],
    [-8.9, 1.2, 1.0],
    [8.9, 1.0, 1.1],
    [-8.4, 6.2, 0.95],
    [8.3, 6.4, 1.0],
    [-1.6, -7.6, 0.8],
    [2.1, -7.5, 0.88],
  ];

  const trunkMat = flatMaterial(0x3b2a22);
  const leafMat = flatMaterial(0x14333d);
  for (const [tx, tz, scale] of treeCoords) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.8, 6), trunkMat);
    trunk.position.y = 0.4;
    tree.add(trunk);

    const lower = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.5, 6), leafMat);
    lower.position.y = 1.35;
    tree.add(lower);

    const upper = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.2, 6), leafMat);
    upper.position.y = 2.15;
    tree.add(upper);

    tree.position.set(tx, 0, tz);
    tree.scale.setScalar(scale);
    group.add(tree);
  }

  return { group, lights };
}

function buildWellGeometry(target: THREE.Group): LandmarkVisual["baseLights"] {
  const stoneMat = flatMaterial(0x64748b);
  const woodMat = flatMaterial(0x6b4423);
  const roofMat = flatMaterial(0x334155);

  // Stone well rim (cylinder) + dark water surface inside
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.85, 8), stoneMat);
  rim.position.y = 0.45;
  target.add(rim);

  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.75, 0.08, 8),
    flatMaterial(0x1d4ed8, { emissive: 0x1e3a8a, emissiveIntensity: 0.4, roughness: 0.3 }),
  );
  water.position.y = 0.86;
  target.add(water);

  // Two wooden posts holding a small roof
  for (const side of [-0.75, 0.75]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.14), woodMat);
    post.position.set(side, 1.45, 0);
    target.add(post);
  }

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.85, 4), roofMat);
  roof.position.y = 2.45;
  roof.rotation.y = Math.PI / 4;
  target.add(roof);

  // Small warm hanging lantern
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.22, 0.18),
    flatMaterial(0xfcd34d, { emissive: 0xf59e0b, emissiveIntensity: 1.2 }),
  );
  bulb.position.set(0, 1.85, 0.45);
  target.add(bulb);

  const light = new THREE.PointLight(0xffb86c, 2.8, 7.5, 1.7);
  light.position.set(0, 1.8, 0.6);
  target.add(light);

  return [{ light, baseIntensity: 2.8 }];
}

function buildForgeGeometry(target: THREE.Group): LandmarkVisual["baseLights"] {
  const wallMat = flatMaterial(0x475569);
  const roofMat = flatMaterial(0x3b2f2f);
  const chimneyMat = flatMaterial(0x334155);

  // Main forge building
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.45, 1.6), wallMat);
  body.position.y = 0.75;
  target.add(body);

  // Pitched low-poly roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.95, 4), roofMat);
  roof.position.y = 1.92;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.05, 1, 0.85);
  target.add(roof);

  // Stone chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 0.5), chimneyMat);
  chimney.position.set(0.62, 2.0, -0.35);
  target.add(chimney);

  // Glowing forge hearth opening facing the square
  const hearth = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.65, 0.12),
    flatMaterial(0xff7b29, { emissive: 0xff5a1f, emissiveIntensity: 1.8 }),
  );
  hearth.position.set(-0.2, 0.42, 0.78);
  target.add(hearth);

  // Small dark anvil beside the hearth
  const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.26), flatMaterial(0x1e293b));
  anvil.position.set(0.72, 0.18, 0.95);
  target.add(anvil);

  // Warm orange point light illuminating the forge
  const fireLight = new THREE.PointLight(0xff6b24, 6.2, 9.5, 1.6);
  fireLight.position.set(-0.2, 0.9, 1.35);
  target.add(fireLight);

  return [{ light: fireLight, baseIntensity: 6.2, flicker: true }];
}

function buildChapelGeometry(target: THREE.Group): LandmarkVisual["baseLights"] {
  const stoneMat = flatMaterial(0x52607a);
  const roofMat = flatMaterial(0x27344d);
  const spireMat = flatMaterial(0x1e293b);

  // Chapel nave
  const nave = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 2.0), stoneMat);
  nave.position.y = 0.82;
  target.add(nave);

  // Bell tower + tall cone spire
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.95), stoneMat);
  tower.position.set(0, 2.15, -0.3);
  target.add(tower);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.65, 4), spireMat);
  spire.position.set(0, 3.6, -0.3);
  spire.rotation.y = Math.PI / 4;
  target.add(spire);

  // Pitched side roof cap
  const naveRoof = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.75, 4), roofMat);
  naveRoof.position.set(0, 1.98, 0.2);
  naveRoof.rotation.y = Math.PI / 4;
  target.add(naveRoof);

  // Warm glowing chapel window on the front facade
  const windowGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.72, 0.1),
    flatMaterial(0xfde68a, { emissive: 0xfbbf24, emissiveIntensity: 1.3 }),
  );
  windowGlow.position.set(0, 0.95, 0.98);
  target.add(windowGlow);

  const chapelLight = new THREE.PointLight(0xffd27d, 3.0, 7.5, 1.7);
  chapelLight.position.set(0, 1.1, 1.45);
  target.add(chapelLight);

  return [{ light: chapelLight, baseIntensity: 3.0 }];
}

function buildMillGeometry(target: THREE.Group): {
  lights: LandmarkVisual["baseLights"];
  blades: THREE.Group;
} {
  const towerMat = flatMaterial(0x64748b);
  const roofMat = flatMaterial(0x3b2f2f);
  const bladeMat = flatMaterial(0x9a7b56);

  // Tapered mill tower (boxy low-poly octagon)
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 1.12, 2.55, 8), towerMat);
  tower.position.y = 1.3;
  target.add(tower);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.95, 8), roofMat);
  roof.position.y = 3.02;
  target.add(roof);

  // Small warm doorway / window
  const windowBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.48, 0.12),
    flatMaterial(0xfde68a, { emissive: 0xf59e0b, emissiveIntensity: 1.1 }),
  );
  windowBox.position.set(0, 0.75, 1.0);
  target.add(windowBox);

  // Rotating mill blades mounted on the front face
  const blades = new THREE.Group();
  blades.position.set(0, 2.25, 0.95);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 6), flatMaterial(0x475569));
  hub.rotation.x = Math.PI / 2;
  blades.add(hub);

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;

    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.55, 0.08), flatMaterial(0x5c4028));
    spar.position.y = 0.8;
    arm.add(spar);

    const sail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.15, 0.04), bladeMat);
    sail.position.set(0.14, 0.95, 0.02);
    arm.add(sail);

    blades.add(arm);
  }
  target.add(blades);

  const millLight = new THREE.PointLight(0xffcf77, 2.8, 7.5, 1.7);
  millLight.position.set(0, 1.1, 1.5);
  target.add(millLight);

  return { lights: [{ light: millLight, baseIntensity: 2.8 }], blades };
}

export function buildLandmark(id: LocationId): LandmarkVisual {
  const pos = locationPosition(id);
  const group = new THREE.Group();
  group.position.set(pos.x, pos.y, pos.z);
  group.userData.locationId = id;

  // Clickable stone base pad (gives a generous hit target on desktop and mobile)
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(2.15, 2.25, 0.08, 12),
    flatMaterial(0x1f2f4d, { roughness: 0.92 }),
  );
  pad.position.y = 0.04;
  group.add(pad);

  // Hover feedback ring around the base pad
  const hoverRing = new THREE.Mesh(
    new THREE.RingGeometry(2.18, 2.42, 24),
    new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.18,
    }),
  );
  hoverRing.rotation.x = -Math.PI / 2;
  hoverRing.position.y = 0.09;
  group.add(hoverRing);

  let baseLights: LandmarkVisual["baseLights"] = [];
  let millBlades: THREE.Group | undefined;

  if (id === "well") {
    baseLights = buildWellGeometry(group);
  } else if (id === "forge") {
    baseLights = buildForgeGeometry(group);
  } else if (id === "chapel") {
    baseLights = buildChapelGeometry(group);
  } else {
    const mill = buildMillGeometry(group);
    baseLights = mill.lights;
    millBlades = mill.blades;
  }

  // French location label floating cleanly above the building
  const label = createLabelSprite(LOCATION_LABELS[id], {
    bgColor: "rgba(11, 20, 44, 0.88)",
    borderColor: "rgba(147, 197, 253, 0.65)",
    textColor: "#f8fafc",
    scaleX: 2.1,
    scaleY: 0.52,
  });
  label.position.set(0, LANDMARK_LABEL_HEIGHTS[id], 0);
  group.add(label);

  return { id, group, hoverRing, label, baseLights, millBlades };
}

export function characterSignature(slot: CharacterSlot, compactLabel = false): string {
  const labelTier = !slot.lying && slot.offsetIndex >= 4 ? slot.offsetIndex % 2 : 0;
  return `${slot.name}|${slot.seat}|${slot.isYou}|${slot.lying}|${slot.connected}|${labelTier}|${compactLabel}`;
}

// Build a simple low-poly character figure (cylinder body + sphere head + label).
export function buildCharacterVisual(
  slot: CharacterSlot,
  initialPos: THREE.Vector3,
  compactLabel = false,
): CharacterVisual {
  const group = new THREE.Group();
  group.position.copy(initialPos);
  group.userData.playerId = slot.playerId;

  const color = slot.lying ? VICTIM_COLOR : seatColor(slot.seat);
  const bodyMaterial = flatMaterial(color, {
    emissive: slot.isYou && !slot.lying ? color : 0x000000,
    emissiveIntensity: slot.isYou && !slot.lying ? 0.25 : 0,
    roughness: slot.lying ? 0.95 : 0.78,
  });

  const headMaterial = flatMaterial(slot.lying ? 0x8b95a5 : 0xf1d6b8, {
    roughness: 0.85,
  });

  // Inner figure group so lying down rotates only the body, keeping rings & label upright
  const figure = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.78, 7), bodyMaterial);
  body.position.y = 0.42;
  figure.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 8, 6), headMaterial);
  head.position.y = 1.02;
  figure.add(head);

  if (slot.lying) {
    figure.rotation.z = Math.PI / 2;
    figure.position.set(0.45, 0.24, 0);
  }
  group.add(figure);

  // Subtle ground shadow / crime-scene ring for the lying victim
  if (slot.lying) {
    const crimeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 16),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      }),
    );
    crimeRing.rotation.x = -Math.PI / 2;
    crimeRing.position.y = 0.06;
    group.add(crimeRing);
  }

  // Highlight ring beneath your own character
  let youRing: THREE.Mesh | null = null;
  if (slot.isYou) {
    youRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.58, 20),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      }),
    );
    youRing.rotation.x = -Math.PI / 2;
    youRing.position.y = 0.07;
    group.add(youRing);
  }

  // Player name badge in French
  let labelText = slot.name;
  if (slot.lying) {
    labelText = `${slot.name} (corps)`;
  } else if (slot.isYou) {
    labelText = `${slot.name} (toi)`;
  } else if (!slot.connected) {
    labelText = `${slot.name} (hors ligne)`;
  }

  const labelScale = compactLabel && !slot.isYou && !slot.lying ? 0.8 : 1;
  const nameSprite = createLabelSprite(labelText, {
    bgColor: slot.lying
      ? "rgba(69, 10, 10, 0.85)"
      : slot.isYou
        ? "rgba(30, 58, 138, 0.9)"
        : "rgba(15, 23, 42, 0.82)",
    borderColor: slot.lying
      ? "rgba(248, 113, 113, 0.8)"
      : slot.isYou
        ? "rgba(254, 240, 138, 0.9)"
        : "rgba(148, 163, 184, 0.55)",
    textColor: slot.lying ? "#fecaca" : "#f8fafc",
    scaleX: CHARACTER_LABEL_SIZE.width * labelScale,
    scaleY: CHARACTER_LABEL_SIZE.height * labelScale,
  });
  const badgeOffset = labelOffset(slot.lying, slot.offsetIndex);
  nameSprite.position.set(badgeOffset.x, badgeOffset.y, badgeOffset.z);
  group.add(nameSprite);

  return {
    playerId: slot.playerId,
    group,
    youRing,
    target: initialPos.clone(),
    signature: characterSignature(slot, compactLabel),
  };
}

function disposeMaterials(material: THREE.Material | THREE.Material[]): void {
  const materials = Array.isArray(material) ? material : [material];
  for (const mat of materials) {
    if ("map" in mat && mat.map instanceof THREE.Texture) {
      mat.map.dispose();
    }
    mat.dispose();
  }
}

// Recursively release geometries, materials and textures of a Three.js object subtree.
// Three.js shares one internal BufferGeometry across all Sprites, so leave it intact
// when removing individual characters and only dispose it on full scene teardown.
export function disposeObject3D(
  root: THREE.Object3D,
  options: { disposeSharedSpriteGeometry?: boolean } = {},
): void {
  const disposeSpriteGeometry = options.disposeSharedSpriteGeometry ?? false;
  const disposedGeometries = new Set<THREE.BufferGeometry>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (!disposedGeometries.has(obj.geometry)) {
        disposedGeometries.add(obj.geometry);
        obj.geometry.dispose();
      }
      disposeMaterials(obj.material);
    } else if (obj instanceof THREE.Sprite) {
      if (disposeSpriteGeometry && !disposedGeometries.has(obj.geometry)) {
        disposedGeometries.add(obj.geometry);
        obj.geometry.dispose();
      }
      disposeMaterials(obj.material);
    }
  });
}
