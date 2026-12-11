// Pure pointer and touch tap helpers for the 3D village canvas (no Three.js or DOM).

export interface PointerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface NdcPoint {
  x: number;
  y: number;
}

// Maximum finger movement (in CSS pixels) that still counts as a tap.
export const TOUCH_TAP_MAX_MOVE_PX = 18;

// Window (in ms) during which the browser's follow-up synthetic click after a
// touch gesture (tap, drag, multi-touch or cancel) is ignored.
export const TOUCH_CLICK_SUPPRESS_MS = 500;

export function pointerToNdc(clientX: number, clientY: number, rect: PointerRect): NdcPoint | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  return {
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: -((clientY - rect.top) / rect.height) * 2 + 1,
  };
}

export interface TouchTapTracker {
  onPointerDown(
    pointerType: string,
    pointerId: number,
    isPrimary: boolean,
    x: number,
    y: number,
  ): void;
  onPointerMove(pointerType: string, pointerId: number, x: number, y: number): void;
  onPointerUp(
    pointerType: string,
    pointerId: number,
    x: number,
    y: number,
    nowMs: number,
  ): boolean;
  onPointerCancel(pointerId: number, nowMs: number): void;
  shouldIgnoreClick(nowMs: number): boolean;
}

export function createTouchTapTracker(): TouchTapTracker {
  let activeTouch: {
    pointerId: number;
    x: number;
    y: number;
    maxDistance: number;
    rejected: boolean;
  } | null = null;
  let suppressClickUntil: number | null = null;

  return {
    onPointerDown(pointerType, pointerId, isPrimary, x, y) {
      if (pointerType !== "touch") {
        // Switching back to mouse or pen: let its click run normally.
        suppressClickUntil = null;
        return;
      }
      if (!isPrimary) {
        // A second finger turns the gesture into multi-touch, not a single tap.
        if (activeTouch) {
          activeTouch.rejected = true;
        }
        return;
      }
      activeTouch = { pointerId, x, y, maxDistance: 0, rejected: false };
    },

    onPointerMove(pointerType, pointerId, x, y) {
      if (pointerType !== "touch" || !activeTouch || activeTouch.pointerId !== pointerId) {
        return;
      }
      const distance = Math.hypot(x - activeTouch.x, y - activeTouch.y);
      if (distance > activeTouch.maxDistance) {
        activeTouch.maxDistance = distance;
      }
    },

    onPointerUp(pointerType, pointerId, x, y, nowMs) {
      if (pointerType !== "touch" || !activeTouch || activeTouch.pointerId !== pointerId) {
        return false;
      }
      const wasRejected = activeTouch.rejected;
      const distance = Math.max(
        activeTouch.maxDistance,
        Math.hypot(x - activeTouch.x, y - activeTouch.y),
      );
      activeTouch = null;
      // Suppress the browser's synthetic follow-up click whether the touch was
      // accepted as a tap or rejected (drag or multi-touch).
      suppressClickUntil = nowMs + TOUCH_CLICK_SUPPRESS_MS;
      if (wasRejected || distance > TOUCH_TAP_MAX_MOVE_PX) {
        return false;
      }
      return true;
    },

    onPointerCancel(pointerId, nowMs) {
      if (activeTouch && activeTouch.pointerId === pointerId) {
        activeTouch = null;
        suppressClickUntil = nowMs + TOUCH_CLICK_SUPPRESS_MS;
      }
    },

    shouldIgnoreClick(nowMs) {
      if (suppressClickUntil !== null && nowMs <= suppressClickUntil) {
        suppressClickUntil = null;
        return true;
      }
      suppressClickUntil = null;
      return false;
    },
  };
}
