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
});
import { Hold, gesture } from "./motion";
function guard() {
  const p = pose();
  p[15].y = p[16].y = 0.32;
  return p;
}
function attack(side: 0 | 1, kind: "punch" | "upper" | "hook") {
  const p = guard();
  const elbow = p[13 + side],
    wrist = p[15 + side];
  elbow.z = -0.09;
  elbow.y = 0.44;
  wrist.z = -0.22;
  if (kind === "hook") {
    wrist.x = side === 0 ? 0.6 : 0.4;
    elbow.x = side === 0 ? 0.43 : 0.57;
  } else if (kind === "upper") wrist.y = 0.13;
  return p;
}
it("confirms all attacks from guard and re-arms after retraction", () => {
  for (const side of [0, 1] as const)
    for (const kind of ["punch", "upper", "hook"] as const) {
      const d = new MotionDetector();
      d.calibrate(guard());
      const hit = attack(side, kind);
      const expected = (side === 0 ? "left_" : "right_") + kind;
      const sequence = [
        guard(),
        guard(),
        hit,
        hit,
        hit,
        hit,
        hit,
        hit,
        hit,
        hit,
        guard(),
        guard(),
        hit,
        hit,
      ];
      const strikes = sequence
        .map((p, i) => d.update(p, i * 40))
        .filter((r) => r.punch);
      expect(strikes.map((r) => r.punch)).toEqual([expected, expected]);
      expect(strikes.every((r) => r.stance !== "guard")).toBe(true);
    }
});
it("does not score a punch for a single-frame spike, a bad reference or a dropped track", () => {
  const d = new MotionDetector();
  const hit = attack(0, "punch");
  const unstable = attack(0, "punch");
  unstable[15].visibility = 0.6;
  d.calibrate(guard());
  const sequence = [
    guard(),
    guard(),
    hit,
    guard(),
    guard(),
    undefined,
    guard(),
    hit,
    hit,
    guard(),
    guard(),
    unstable,
    hit,
    hit,
  ];
  sequence.forEach((p, i) => expect(d.update(p, i * 40).punch).toBeNull());
  d.calibrate(guard());
  d.update(guard(), 0);
  d.update(guard(), 33);
  expect(d.update(hit, 190).punch).toBeNull();
  expect(d.update(hit, 230).punch).toBeNull();
});
it("ignores wrist-only depth jumps, both hands rising, and crossing wrists", () => {
  const d = new MotionDetector();
  const raised = guard();
  for (const i of [15, 16]) raised[i].z = -0.16;
  const crossed = guard();
  crossed[15].x = 0.6;
  crossed[16].x = 0.4;
  const jump = guard();
  jump[15].z = -0.25;
  d.calibrate(pose());
  [
    pose(),
    pose(),
    raised,
    raised,
    guard(),
    guard(),
    crossed,
    crossed,
    guard(),
    guard(),
    jump,
    jump,
  ].forEach((p, i) => {
    const result = d.update(p, i * 45);
    expect(result.punch).toBeNull();
    if (i >= 2) expect(result.stance).toBe("guard");
  });
});
it("enforces cooldown even for alternating hands", () => {
  const d = new MotionDetector();
  d.calibrate(guard());
  const a = attack(0, "punch"),
    b = attack(1, "punch");
  const seq = [
    guard(),
    guard(),
    a,
    a,
    guard(),
    guard(),
    b,
    b,
    guard(),
    guard(),
    b,
    b,
  ];
  expect(seq.map((p, i) => d.update(p, i * 40).punch).filter(Boolean)).toEqual([
    "left_punch",
    "right_punch",
  ]);
});
it("recognizes mirrored movement without counting depth noise", () => {
  const d = new MotionDetector();
  const p = guard().map((pt) => ({ ...pt, x: 1 - pt.x }));
  d.calibrate(p);
  d.update(p, 0);
  d.update(p, 50);
  p[15].z = -0.2;
  expect(d.update(p, 100).punch).toBeNull();
  expect(d.update(p, 150).punch).toBeNull();
  p[0].x = 0.62;
  expect(d.update(p, 200).stance).toBe("weave_left");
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

it("keeps a tucked guard when the whole forearm shifts in depth", () => {
  const d = new MotionDetector();
  const tucked = guard();
  tucked[13].y = 0.62;
  const noise = attack(0, "punch");
  noise[13].y = 0.55;
  d.calibrate(tucked);
  for (const [i, p] of [
    tucked,
    tucked,
    noise,
    noise,
    tucked,
    tucked,
  ].entries()) {
    expect(d.update(p, i * 40)).toMatchObject({ stance: "guard", punch: null });
  }
});
it.each([10, 15, 24, 30])("recognizes a deliberate jab at %i fps", (fps) => {
  const d = new MotionDetector();
  d.calibrate(guard());
  const jab = attack(0, "punch");
  const motion = [guard(), guard(), jab, jab].map((p, i) =>
    d.update(p, (i * 1000) / fps),
  );
  expect(motion.map((m) => m.punch)).toEqual([null, null, null, "left_punch"]);
});
