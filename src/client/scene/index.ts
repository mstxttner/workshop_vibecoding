// 3D low-poly village square scene driven solely by PlayerView.

import * as THREE from "three";
import { LOCATION_IDS, type LocationId } from "../../shared/locations";
import type { PlayerId, PlayerView } from "../../shared/protocol";
import {
  CAMERA_ELEVATION_RAD,
  CAMERA_FOV_DEG,
  CAMERA_LOOK_TARGET,
  CAMERA_MAX_SWAY_RAD,
  cameraDistanceForViewport,
  characterLabelIds,
  characterPosition,
  characterSlots,
  lightingFor,
  resolveHitLocation,
  type CharacterSlot,
  type SceneHit,
} from "./layout";
import {
  buildCharacterVisual,
  buildLandmark,
  buildSquareEnvironment,
  characterSignature,
  disposeObject3D,
  type CharacterVisual,
  type LandmarkVisual,
} from "./primitives";
import { createTouchTapTracker, pointerToNdc } from "./pointer";

export interface SceneHandlers {
  onLocationClick(location: LocationId): void;
}

export interface VillageScene {
  update(view: PlayerView): void;
  dispose(): void;
}

// Walk up an intersected object's ancestry to identify a character or landmark hit.
function findSceneHit(obj: THREE.Object3D | null): SceneHit | null {
  let current: THREE.Object3D | null = obj;
  while (current) {
    if (typeof current.userData.playerId === "string") {
      return { kind: "player", playerId: current.userData.playerId };
    }
    if (typeof current.userData.locationId === "string") {
      return { kind: "location", locationId: current.userData.locationId as LocationId };
    }
    current = current.parent;
  }
  return null;
}

export function createVillageScene(
  container: HTMLElement,
  handlers: SceneHandlers,
): VillageScene {
  const scene = new THREE.Scene();
  const initialLighting = lightingFor("lobby");
  const backgroundColor = new THREE.Color(initialLighting.backgroundHex);
  const sceneFog = new THREE.FogExp2(initialLighting.fogHex, 0.013);
  scene.background = backgroundColor;
  scene.fog = sceneFog;

  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, width / height, 0.5, 90);
  const lookTarget = new THREE.Vector3(
    CAMERA_LOOK_TARGET.x,
    CAMERA_LOOK_TARGET.y,
    CAMERA_LOOK_TARGET.z,
  );

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  const previousContainerTouchAction = container.style.touchAction;
  container.style.touchAction = "none";
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  // Scene lights updated per game phase
  const ambientLight = new THREE.AmbientLight(
    initialLighting.ambientHex,
    initialLighting.ambientIntensity,
  );
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(
    initialLighting.directionalHex,
    initialLighting.directionalIntensity,
  );
  dirLight.position.set(7, 14, 9);
  scene.add(dirLight);

  // Ground, plaza, paths, central lantern and border trees
  const environment = buildSquareEnvironment();
  scene.add(environment.group);

  // Four clickable landmarks
  const landmarks: LandmarkVisual[] = [];
  const landmarkGroups: THREE.Group[] = [];
  for (const id of LOCATION_IDS) {
    const landmark = buildLandmark(id);
    landmarks.push(landmark);
    landmarkGroups.push(landmark.group);
    scene.add(landmark.group);
  }

  // Characters currently drawn on the square, keyed by playerId
  const charactersRoot = new THREE.Group();
  scene.add(charactersRoot);
  const characters = new Map<string, CharacterVisual>();

  let currentPointLightScale = initialLighting.pointLightScale;
  let currentView: PlayerView | null = null;
  let hoveredLocation: LocationId | null = null;
  let focusedPlayer: PlayerId | null = null;
  let visibleSlots: CharacterSlot[] = [];
  let cameraDistance = 18;
  let activeSlotsPerLocation = 4;
  let disposed = false;

  // Keep the entire village square (all slots and labels) framed on any viewport.
  function updateCameraFraming(w: number, h: number): void {
    const safeW = Math.max(w, 1);
    const safeH = Math.max(h, 1);
    cameraDistance = cameraDistanceForViewport(safeW, safeH, activeSlotsPerLocation);
    camera.aspect = safeW / safeH;
    camera.far = Math.max(90, cameraDistance + 40);
    camera.updateProjectionMatrix();
    renderer.setSize(safeW, safeH);

    // Keep atmospheric fog light even when narrow portrait screens pull the camera back.
    sceneFog.density = Math.min(0.013, 0.26 / cameraDistance);
  }

  updateCameraFraming(width, height);

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const tapTracker = createTouchTapTracker();

  function pickScene(event: { clientX: number; clientY: number }): {
    location: LocationId;
    playerId: PlayerId | null;
  } | null {
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = pointerToNdc(event.clientX, event.clientY, rect);
    if (!ndc) return null;
    pointerNdc.set(ndc.x, ndc.y);

    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects([...landmarkGroups, charactersRoot], true);
    for (const hit of hits) {
      if (!hit.object.visible) continue;
      const sceneHit = findSceneHit(hit.object);
      const location = resolveHitLocation(sceneHit, currentView);
      if (location) {
        return { location, playerId: sceneHit?.kind === "player" ? sceneHit.playerId : null };
      }
    }
    return null;
  }

  function applyCharacterLabels(): void {
    const labels = characterLabelIds(visibleSlots, focusedPlayer);
    for (const [playerId, visual] of characters) {
      visual.nameBadge.visible = labels.has(playerId);
    }
  }

  function focusPlayer(playerId: PlayerId | null): void {
    if (focusedPlayer === playerId) return;
    focusedPlayer = playerId;
    applyCharacterLabels();
  }

  function applyHoverVisuals(): void {
    renderer.domElement.style.cursor = hoveredLocation ? "pointer" : "default";
    for (const landmark of landmarks) {
      const active = landmark.id === hoveredLocation;
      const ringMat = landmark.hoverRing.material as THREE.MeshBasicMaterial;
      ringMat.opacity = active ? 0.85 : 0.18;
      ringMat.color.setHex(active ? 0xfef08a : 0x93c5fd);
      landmark.label.scale.set(active ? 2.35 : 2.1, active ? 0.58 : 0.52, 1);
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (disposed) return;
    if (event.pointerType === "touch") {
      tapTracker.onPointerMove(event.pointerType, event.pointerId, event.clientX, event.clientY);
      return;
    }
    const hit = pickScene(event);
    focusPlayer(hit?.playerId ?? null);
    const next = hit?.location ?? null;
    if (next !== hoveredLocation) {
      hoveredLocation = next;
      applyHoverVisuals();
    }
  }

  function onPointerLeave(event: PointerEvent): void {
    if (disposed || event.pointerType === "touch") return;
    focusPlayer(null);
    if (hoveredLocation !== null) {
      hoveredLocation = null;
      applyHoverVisuals();
    }
  }

  function onPointerDown(event: PointerEvent): void {
    if (disposed) return;
    tapTracker.onPointerDown(
      event.pointerType,
      event.pointerId,
      event.isPrimary,
      event.clientX,
      event.clientY,
    );
  }

  function onPointerUp(event: PointerEvent): void {
    if (disposed) return;
    const isTap = tapTracker.onPointerUp(
      event.pointerType,
      event.pointerId,
      event.clientX,
      event.clientY,
      performance.now(),
    );
    if (!isTap) return;
    activateLocation(event);
  }

  function onPointerCancel(event: PointerEvent): void {
    if (disposed) return;
    tapTracker.onPointerCancel(event.pointerId, performance.now());
  }

  function activateLocation(event: MouseEvent): void {
    const hit = pickScene(event);
    focusPlayer(hit?.playerId ?? null);
    if (hit) handlers.onLocationClick(hit.location);
  }

  function onClick(event: MouseEvent): void {
    if (disposed) return;
    if (tapTracker.shouldIgnoreClick(performance.now())) return;
    activateLocation(event);
  }

  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerleave", onPointerLeave);
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointercancel", onPointerCancel);
  renderer.domElement.addEventListener("click", onClick);

  let resizeObserver: ResizeObserver | null = null;
  const onWindowResize = (): void => {
    if (disposed) return;
    updateCameraFraming(container.clientWidth, container.clientHeight);
  };

  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      const entry = entries[0];
      if (entry) {
        updateCameraFraming(entry.contentRect.width, entry.contentRect.height);
      }
    });
    resizeObserver.observe(container);
  } else {
    window.addEventListener("resize", onWindowResize);
  }

  // Animation loop: gentle camera sway, spinning mill blades, forge flicker, smooth moves.
  let rafId = 0;
  let lastTime = performance.now();

  function animate(now: number): void {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const delta = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    const elapsed = now / 1000;

    // Gentle isometric-like orbit sway showing the whole square
    const sway = Math.sin(elapsed * 0.18) * CAMERA_MAX_SWAY_RAD;
    const elevation = CAMERA_ELEVATION_RAD;
    const horizontalRadius = Math.cos(elevation) * cameraDistance;
    camera.position.set(
      Math.sin(sway) * horizontalRadius,
      Math.sin(elevation) * cameraDistance,
      Math.cos(sway) * horizontalRadius + lookTarget.z,
    );
    camera.lookAt(lookTarget);

    // Animate mill blades and warm point lights (with subtle forge flicker)
    for (const landmark of landmarks) {
      if (landmark.millBlades) {
        landmark.millBlades.rotation.z -= delta * 0.55;
      }
      for (const entry of landmark.baseLights) {
        const flicker = entry.flicker ? 0.9 + 0.1 * Math.sin(elapsed * 8.2) : 1;
        entry.light.intensity = entry.baseIntensity * currentPointLightScale * flicker;
      }
    }
    for (const entry of environment.lights) {
      entry.light.intensity = entry.baseIntensity * currentPointLightScale;
    }

    // Smoothly move characters toward their target slot and pulse "you" highlight
    const lerpAlpha = 1 - Math.exp(-delta * 7);
    for (const visual of characters.values()) {
      visual.group.position.lerp(visual.target, lerpAlpha);
      if (visual.youRing) {
        const pulse = 1 + 0.08 * Math.sin(elapsed * 3.4);
        visual.youRing.scale.set(pulse, pulse, 1);
      }
    }

    renderer.render(scene, camera);
  }

  rafId = requestAnimationFrame(animate);

  function update(view: PlayerView): void {
    if (disposed) return;
    currentView = view;

    // 1. Apply lighting for the current phase
    const preset = lightingFor(view.phase);
    backgroundColor.setHex(preset.backgroundHex);
    sceneFog.color.setHex(preset.fogHex);
    ambientLight.color.setHex(preset.ambientHex);
    ambientLight.intensity = preset.ambientIntensity;
    dirLight.color.setHex(preset.directionalHex);
    dirLight.intensity = preset.directionalIntensity;
    currentPointLightScale = preset.pointLightScale;

    // 2. Reconcile visible characters strictly from characterSlots(view)
    const slots = characterSlots(view);
    visibleSlots = slots;
    const neededSlots = slots.reduce(
      (max, slot) => (slot.lying ? max : Math.max(max, slot.offsetIndex + 1)),
      4,
    );
    if (neededSlots !== activeSlotsPerLocation) {
      activeSlotsPerLocation = neededSlots;
      updateCameraFraming(container.clientWidth, container.clientHeight);
    }

    const visibleIds = new Set<string>();

    for (const slot of slots) {
      visibleIds.add(slot.playerId);
      const pos = characterPosition(slot.location, slot.offsetIndex);
      const targetVec = new THREE.Vector3(pos.x, pos.y, pos.z);
      const sig = characterSignature(slot);
      const existing = characters.get(slot.playerId);

      if (existing && existing.signature === sig) {
        existing.target.copy(targetVec);
        if (slot.lying) {
          // A body never walks: snap immediately so it can never slide.
          existing.group.position.copy(targetVec);
        }
      } else {
        // Snap immediately for new characters or a newly lying corpse so bodies do not slide.
        const startPos = existing && !slot.lying ? existing.group.position.clone() : targetVec;
        if (existing) {
          charactersRoot.remove(existing.group);
          disposeObject3D(existing.group);
        }
        const created = buildCharacterVisual(slot, startPos);
        created.target.copy(targetVec);
        charactersRoot.add(created.group);
        characters.set(slot.playerId, created);
      }
    }

    // Remove characters that should no longer be drawn (e.g. hidden at night)
    for (const [playerId, visual] of characters.entries()) {
      if (!visibleIds.has(playerId)) {
        charactersRoot.remove(visual.group);
        disposeObject3D(visual.group);
        characters.delete(playerId);
      }
    }
    if (focusedPlayer && !visibleIds.has(focusedPlayer)) focusedPlayer = null;
    applyCharacterLabels();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;

    cancelAnimationFrame(rafId);

    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    } else {
      window.removeEventListener("resize", onWindowResize);
    }

    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer.domElement.removeEventListener("pointerup", onPointerUp);
    renderer.domElement.removeEventListener("pointercancel", onPointerCancel);
    renderer.domElement.removeEventListener("click", onClick);

    container.style.touchAction = previousContainerTouchAction;
    disposeObject3D(scene, { disposeSharedSpriteGeometry: true });
    characters.clear();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return { update, dispose };
}
