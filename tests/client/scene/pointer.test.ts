import { describe, expect, it } from "vitest";
import {
  createTouchTapTracker,
  pointerToNdc,
  TOUCH_CLICK_SUPPRESS_MS,
  TOUCH_TAP_MAX_MOVE_PX,
} from "../../../src/client/scene/pointer";

describe("pointerToNdc", () => {
  const rect = { left: 100, top: 50, width: 400, height: 200 };

  it("maps center and corners of the canvas to normalized device coordinates", () => {
    expect(pointerToNdc(300, 150, rect)).toEqual({ x: 0, y: 0 });
    expect(pointerToNdc(100, 50, rect)).toEqual({ x: -1, y: 1 });
    expect(pointerToNdc(500, 250, rect)).toEqual({ x: 1, y: -1 });
  });

  it("returns null for an empty canvas rect", () => {
    expect(pointerToNdc(10, 10, { left: 0, top: 0, width: 0, height: 200 })).toBeNull();
    expect(pointerToNdc(10, 10, { left: 0, top: 0, width: 200, height: 0 })).toBeNull();
  });
});

describe("createTouchTapTracker", () => {
  it("recognizes a primary touch tap with slight finger drift and suppresses the follow-up click", () => {
    const tracker = createTouchTapTracker();

    tracker.onPointerDown("touch", 1, true, 120, 200);
    expect(tracker.onPointerUp("touch", 1, 126, 205, 1000)).toBe(true);
    // Browser follow-up compatibility click arrives shortly after pointerup and is ignored once.
    expect(tracker.shouldIgnoreClick(1040)).toBe(true);
    expect(tracker.shouldIgnoreClick(1060)).toBe(false);
  });

  it("ignores a finger drag longer than the tap threshold and suppresses its synthetic click", () => {
    const tracker = createTouchTapTracker();

    tracker.onPointerDown("touch", 1, true, 100, 100);
    expect(tracker.onPointerUp("touch", 1, 100 + TOUCH_TAP_MAX_MOVE_PX + 1, 100, 1000)).toBe(
      false,
    );
    expect(tracker.shouldIgnoreClick(1020)).toBe(true);
    expect(tracker.shouldIgnoreClick(1040)).toBe(false);
  });

  it("rejects a touch round trip that moves 100 px away and returns to the start", () => {
    const tracker = createTouchTapTracker();

    tracker.onPointerDown("touch", 1, true, 100, 100);
    tracker.onPointerMove("touch", 1, 200, 100);
    tracker.onPointerMove("touch", 1, 100, 100);
    expect(tracker.onPointerUp("touch", 1, 100, 100, 1000)).toBe(false);
    expect(tracker.shouldIgnoreClick(1020)).toBe(true);
  });

  it("accepts a touch tap with small drift during pointermove", () => {
    const tracker = createTouchTapTracker();

    tracker.onPointerDown("touch", 1, true, 100, 100);
    tracker.onPointerMove("touch", 1, 110, 104);
    tracker.onPointerMove("touch", 1, 103, 102);
    expect(tracker.onPointerUp("touch", 1, 103, 102, 1000)).toBe(true);
  });

  it("cancels a pending tap on multi-touch or pointercancel and suppresses synthetic click", () => {
    const tracker = createTouchTapTracker();

    tracker.onPointerDown("touch", 1, true, 100, 100);
    tracker.onPointerDown("touch", 2, false, 180, 180);
    expect(tracker.onPointerUp("touch", 1, 100, 100, 1000)).toBe(false);
    expect(tracker.shouldIgnoreClick(1020)).toBe(true);

    tracker.onPointerDown("touch", 3, true, 100, 100);
    tracker.onPointerCancel(3, 1080);
    expect(tracker.onPointerUp("touch", 3, 100, 100, 1100)).toBe(false);
    expect(tracker.shouldIgnoreClick(1120)).toBe(true);
  });

  it("lets desktop mouse clicks pass through immediately even right after a touch tap", () => {
    const tracker = createTouchTapTracker();

    expect(tracker.shouldIgnoreClick(0)).toBe(false);

    tracker.onPointerDown("touch", 1, true, 50, 50);
    expect(tracker.onPointerUp("touch", 1, 50, 50, 1000)).toBe(true);

    // Hybrid device: mouse pointerdown clears any pending touch click suppression.
    tracker.onPointerDown("mouse", 2, true, 80, 80);
    expect(tracker.onPointerUp("mouse", 2, 80, 80, 1050)).toBe(false);
    expect(tracker.shouldIgnoreClick(1060)).toBe(false);
  });

  it("expires click suppression after TOUCH_CLICK_SUPPRESS_MS if no follow-up click arrives", () => {
    const tracker = createTouchTapTracker();

    tracker.onPointerDown("touch", 1, true, 50, 50);
    expect(tracker.onPointerUp("touch", 1, 50, 50, 1000)).toBe(true);
    expect(tracker.shouldIgnoreClick(1000 + TOUCH_CLICK_SUPPRESS_MS + 1)).toBe(false);
  });
});

describe("touch and mouse selection flows", () => {
  it("drag then synthetic click selects no location", () => {
    const tracker = createTouchTapTracker();
    let selections = 0;

    tracker.onPointerDown("touch", 1, true, 100, 100);
    tracker.onPointerMove("touch", 1, 200, 100);
    tracker.onPointerMove("touch", 1, 100, 100);
    if (tracker.onPointerUp("touch", 1, 100, 100, 1000)) selections += 1;
    if (!tracker.shouldIgnoreClick(1030)) selections += 1;

    expect(selections).toBe(0);
  });

  it("cancelled touch then synthetic click selects no location", () => {
    const tracker = createTouchTapTracker();
    let selections = 0;

    tracker.onPointerDown("touch", 1, true, 100, 100);
    tracker.onPointerCancel(1, 1000);
    if (!tracker.shouldIgnoreClick(1030)) selections += 1;

    expect(selections).toBe(0);
  });

  it("tap followed by synthetic click selects one location", () => {
    const tracker = createTouchTapTracker();
    let selections = 0;

    tracker.onPointerDown("touch", 1, true, 100, 100);
    tracker.onPointerMove("touch", 1, 104, 103);
    if (tracker.onPointerUp("touch", 1, 104, 103, 1000)) selections += 1;
    if (!tracker.shouldIgnoreClick(1030)) selections += 1;

    expect(selections).toBe(1);
  });

  it("mouse click selects one location", () => {
    const tracker = createTouchTapTracker();
    let selections = 0;

    tracker.onPointerDown("mouse", 1, true, 120, 120);
    if (tracker.onPointerUp("mouse", 1, 120, 120, 1000)) selections += 1;
    if (!tracker.shouldIgnoreClick(1010)) selections += 1;

    expect(selections).toBe(1);
  });

  it("tap then mouse click selects two locations", () => {
    const tracker = createTouchTapTracker();
    let selections = 0;

    tracker.onPointerDown("touch", 1, true, 100, 100);
    if (tracker.onPointerUp("touch", 1, 100, 100, 1000)) selections += 1;
    if (!tracker.shouldIgnoreClick(1020)) selections += 1;

    tracker.onPointerDown("mouse", 2, true, 200, 200);
    if (tracker.onPointerUp("mouse", 2, 200, 200, 1050)) selections += 1;
    if (!tracker.shouldIgnoreClick(1060)) selections += 1;

    expect(selections).toBe(2);
  });
});
