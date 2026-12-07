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
