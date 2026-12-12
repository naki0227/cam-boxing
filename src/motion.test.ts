import { describe, expect, it } from "vitest";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { MotionDetector } from "./motion";

function pose(): NormalizedLandmark[] {
  const points = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));
  points[0] = { x: 0.5, y: 0.25, z: 0, visibility: 1 };
  points[11] = { x: 0.35, y: 0.45, z: 0, visibility: 1 };
  points[12] = { x: 0.65, y: 0.45, z: 0, visibility: 1 };
  points[13] = { x: 0.3, y: 0.57, z: 0, visibility: 1 };
  points[14] = { x: 0.7, y: 0.57, z: 0, visibility: 1 };
  points[15] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };
  points[16] = { x: 0.6, y: 0.6, z: 0, visibility: 1 };
  return points;
}

describe("MotionDetector", () => {
  it("needs a visible pose before calibration", () => {
    const detector = new MotionDetector();
    const hidden = pose();
    hidden[0].visibility = 0.2;
    expect(detector.calibrate(hidden)).toBe(false);
    expect(detector.update(hidden, 0).punch).toBeNull();
  });

  it("detects guard, duck and weaving after calibration", () => {
    const detector = new MotionDetector();
    expect(detector.calibrate(pose())).toBe(true);
    const guard = pose();
    guard[15].y = guard[16].y = 0.28;
    expect(detector.update(guard, 100).stance).toBe("guard");
    const duck = pose();
    duck[0].y = 0.4;
    expect(detector.update(duck, 200).stance).toBe("duck");
    const weave = pose();
    weave[0].x = 0.38;
    expect(detector.update(weave, 300).stance).toBe("weave_left");
  });

  it("emits a forward punch once per cooldown", () => {
    const detector = new MotionDetector();
    detector.calibrate(pose());
    const punch = pose();
    punch[13] = { x: 0.37, y: 0.52, z: -0.08, visibility: 1 };
    punch[15] = { x: 0.39, y: 0.59, z: -0.14, visibility: 1 };
    expect(detector.update(punch, 100).punch).toBe("left_punch");
    detector.update(pose(), 200);
    expect(detector.update(punch, 300).punch).toBeNull();
    detector.update(pose(), 500);
    expect(detector.update(punch, 600).punch).toBe("left_punch");
  });
});

import { Hold, gesture } from "./motion";

it("separates a lead hook, rear uppercut and rear straight", () => {
  const detector = new MotionDetector();
  const guard = pose();
  guard[15].y = guard[16].y = 0.32;
  detector.calibrate(guard);
  const hook = pose();
  hook[15].x = 0.6;
  hook[15].y = 0.32;
  expect(detector.update(hook, 60).punch).toBe("left_hook");
  detector.calibrate(pose());
  const upper = pose();
  upper[16].y = 0.33;
  upper[16].z = -0.08;
  expect(detector.update(upper, 100).punch).toBe("right_upper");
  detector.calibrate(pose());
  const straight = pose();
  straight[14].x = 0.63;
  straight[14].y = 0.52;
  straight[16].x = 0.61;
  straight[16].y = 0.59;
  straight[16].z = -0.14;
  expect(detector.update(straight, 200).punch).toBe("right_punch");
});
it("moves sideways in mirror coordinates without punching", () => {
  const detector = new MotionDetector();
  detector.calibrate(pose());
  for (const dx of [-0.18, 0.18]) {
    const shifted = pose().map((p) => ({ ...p, x: p.x + dx }));
    expect(detector.update(shifted, dx < 0 ? 50 : 140)).toMatchObject({
      stance: dx < 0 ? "step_right" : "step_left",
      punch: null,
    });
  }
});
it("distinguishes guard and rematch and resets interrupted holds", () => {
  const p = pose();
  p[15].y = p[16].y = 0.3;
  expect(gesture(p, false)).toBe(true);
  expect(gesture(p, true)).toBe(false);
  p[15].y = p[16].y = 0.1;
  expect(gesture(p, true)).toBe(true);
  expect(gesture(p, false)).toBe(false);
  const hold = new Hold();
  hold.update(true, 0);
  expect(hold.update(true, 1100)).toBe(0);
  hold.update(false, 1200);
  for (let i = 0; i < 6; i++)
    expect(hold.update(true, 1300 + i * 200)).toBeLessThan(1);
  expect(hold.update(true, 2500)).toBe(1);
  expect(hold.update(true, 2600)).toBe(0);
});

it("recognizes depth-first punches and mirrored head movement", () => {
  const d = new MotionDetector();
  const p = pose();
  p[11].x = 0.65;
  p[12].x = 0.35;
  p[15].x = 0.6;
  p[15].y = 0.32;
  d.calibrate(p);
  p[15] = { ...p[15], z: -0.2 };
  expect(d.update(p, 100).punch).toBe("left_punch");
  p[0].x = 0.62;
  expect(d.update(p, 150).stance).toBe("weave_left");
});
