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

import { fistVisible, inCameraUnits, trackingHint } from "./motion";
it.each([0, 1] as const)(
  "calibrates with shoulders only, then tracks a short punch on side %i",
  (side) => {
    const p = guard();
    for (const i of [13, 14, 15, 16]) p[i].visibility = 0.08;
    const detector = new MotionDetector();
    expect(detector.calibrate(p)).toBe(true);
    expect(trackingHint(p)).toContain("拳");
    expect(gesture(p, false)).toBe(false);
    const raised = structuredClone(p);
    raised[13 + side].visibility = 0.47;
    raised[15 + side].visibility = 0.51;
    expect(fistVisible(raised, side)).toBe(true);
    expect(gesture(raised, false)).toBe(true);
    const jab = structuredClone(raised);
    jab[13 + side].y = 0.51;
    jab[13 + side].z = -0.016;
    jab[15 + side].z = -0.1;
    const hits = [raised, raised, jab, jab].map(
      (f, i) => detector.update(f, i * 50).punch,
    );
    expect(hits).toEqual([
      null,
      null,
      null,
      side === 0 ? "left_punch" : "right_punch",
    ]);
  },
);
it("preserves arm travel and face distance in portrait as well as landscape", () => {
  for (const [w, h] of [
    [640, 480],
    [480, 640],
    [720, 1280],
  ]) {
    const d = new MotionDetector();
    const frame = (p: ReturnType<typeof guard>) =>
      inCameraUnits(
        p.map((pt) => ({ ...pt, y: (pt.y * w) / h })),
        w,
        h,
      )!;
    const g = frame(guard()),
      jab = frame(attack(1, "punch"));
    d.calibrate(g);
    expect(d.update(g, 0).stance).toBe("guard");
    d.update(g, 75);
    d.update(jab, 150);
    expect(d.update(jab, 225).punch).toBe("right_punch");
  }
});

it.each([0, 1] as const)(
  "scores a short front punch without elbows on side %i",
  (side) => {
    const p = guard();
    p[13].visibility = p[14].visibility = p[16 - side].visibility = 0.01;
    const d = new MotionDetector();
    expect(d.calibrate(p)).toBe(true);
    expect(trackingHint(p)).toContain(side === 0 ? "左手" : "右手");
    const jab = structuredClone(p);
    jab[15 + side].x += side === 0 ? 0.055 : -0.055;
    jab[15 + side].z = -0.085;
    const moves = [p, p, jab, jab, jab, p, p, p, p, jab, jab]
      .map((frame, i) => d.update(frame, i * 50).punch)
      .filter(Boolean);
    expect(moves).toEqual(
      Array(2).fill(side === 0 ? "left_punch" : "right_punch"),
    );
  },
);
it("requires image evidence for elbow-free head-on strikes", () => {
  const p = guard();
  p[13].visibility = p[14].visibility = 0;
  for (const i of [17, 19])
    p[i] = { ...p[15], y: 0.27, x: i === 17 ? 0.38 : 0.42 };
  const depth = structuredClone(p);
  depth[15].z = -0.12;
  const real = structuredClone(depth);
  for (const i of [17, 19]) {
    real[i].y = 0.24;
    real[i].z = -0.14;
  }
  const d = new MotionDetector();
  d.calibrate(p);
  const moves = [p, p, depth, depth, p, p, real, real].map(
    (f, i) => d.update(f, i * 55).punch,
  );
  expect(moves).toEqual([
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    "left_punch",
  ]);
});

it.each([5, 6, 8, 12])("keeps cropped punches at a steady %i fps", (fps) => {
  const p = guard();
  p[13].visibility = p[14].visibility = 0;
  const j = structuredClone(p);
  j[15].x += 0.06;
  j[15].z = -0.1;
  const d = new MotionDetector();
  d.calibrate(p);
  const hits = [p, p, p, j, j, j].map(
    (f, i) => d.update(f, (i * 1000) / fps).punch,
  );
  expect(hits.filter(Boolean)).toEqual(["left_punch"]);
});

it("handles uneven frame delivery during a cropped jab", () => {
  const d = new MotionDetector();
  const g = guard();
  g[13].visibility = g[14].visibility = 0;
  const hit = structuredClone(g);
  hit[15].x += 0.06;
  hit[15].z = -0.093;
  d.calibrate(g);
  const times = [0, 55, 224, 324, 399, 454, 626, 667];
  expect(
    times.map((t) => d.update(t < 626 ? g : hit, t).punch).filter(Boolean),
  ).toEqual(["left_punch"]);
});

import { canTrack, validPose } from "./motion";
it.each([0, 1] as const)(
  "keeps a cropped punch when the fist covers the nose on side %i",
  (side) => {
    const d = new MotionDetector();
    const g = guard();
    g[13].visibility = g[14].visibility = g[16 - side].visibility = 0;
    d.calibrate(g);
    const hit = structuredClone(g);
    hit[0] = { x: NaN, y: NaN, z: NaN, visibility: 0 };
    hit[15 + side] = { x: 0.5, y: 0.26, z: -0.12, visibility: 0.58 };
    expect(validPose(hit)).toBe(false);
    expect(canTrack(hit, false)).toBe(false);
    expect(canTrack(hit, true)).toBe(true);
    expect(trackingHint(hit, true)).toContain(side === 0 ? "左手" : "右手");
    expect(gesture(hit, false)).toBe(false);
    const frames = [g, g, hit, hit, hit, g, g];
    const moves = frames
      .map((f, i) => d.update(f, i * 45).punch)
      .filter(Boolean);
    expect(moves).toEqual([side === 0 ? "left_punch" : "right_punch"]);
    expect(hit[0].x).toBeNaN();
  },
);
it("keeps guard during face occlusion without creating head movement or punches", () => {
  const d = new MotionDetector();
  const g = guard();
  d.calibrate(g);
  for (let t = 0; t < 3000; t += 45) {
    const p = guard();
    p[0] = { x: 0.1, y: 0.92, z: 0, visibility: 0.02 };
    p[15].z = Math.sin(t) * 0.18;
    expect(d.update(p, t)).toMatchObject({ stance: "guard", punch: null });
  }
  expect(d.update(g, 3050)).toMatchObject({ stance: "guard", punch: null });
});
it("requires real shoulders and at least one fist when the face is hidden", () => {
  const d = new MotionDetector();
  const p = guard();
  d.calibrate(p);
  p[0].visibility = 0;
  p[15].visibility = p[16].visibility = 0;
  expect(canTrack(p, true)).toBe(false);
  p[15].visibility = 1;
  p[11].visibility = 0;
  expect(canTrack(p, true)).toBe(false);
  expect(d.update(p, 150)).toMatchObject({ confidence: 0, punch: null });
});

function recognize(end: ReturnType<typeof guard>, start = guard()) {
  const d = new MotionDetector();
  d.calibrate(start);
  return [start, start, end, end, end]
    .map((f, i) => d.update(f, i * 45).punch)
    .filter(Boolean);
}
it("does not choose a left guard adjustment over a committed rear straight", () => {
  const right = attack(1, "punch");
  right[15].x += 0.055;
  right[15].z = -0.078;
  expect(recognize(right)).toEqual(["right_punch"]);
});
it("keeps a forward-dominant right punch straight when it crosses the center", () => {
  const right = attack(1, "punch");
  right[16].x = 0.46;
  expect(recognize(right)).toEqual(["right_punch"]);
});
it("does not turn both hands closing the guard into a hook", () => {
  const close = guard();
  close[15].x = 0.534;
  close[15].z = -0.03;
  close[16].x = 0.52;
  close[16].z = -0.03;
  expect(recognize(close)).toEqual([]);
});
it("does not turn a hand moving back to its shoulder from across the face into a punch", () => {
  const crossed = guard();
  crossed[16].x = 0.39;
  const back = guard();
  back[16].x = 0.32;
  back[16].z = -0.09;
  expect(recognize(back, crossed)).toEqual([]);
});
it("detects head-on right reach from coherent fingertip growth with cropped elbows", () => {
  const start = guard();
  start[13].visibility = start[14].visibility = 0;
  for (const i of [18, 20, 22])
    start[i] = { ...start[16], y: 0.272, x: 0.6 + (i - 20) * 0.009 };
  const end = structuredClone(start);
  end[16].z = -0.074;
  for (const i of [18, 20, 22]) {
    end[i].y = 0.258;
    end[i].x = 0.6 + (i - 20) * 0.012;
    end[i].z = -0.025;
  }
  expect(recognize(end, start)).toEqual(["right_punch"]);
});

import { cameraHands } from "./motion";
it("follows the original right fist when the landmark IDs switch", () => {
  const start = guard();
  const hit = attack(1, "punch");
  for (const i of [15, 17, 19, 21]) [hit[i], hit[i + 1]] = [hit[i + 1], hit[i]];
  expect(recognize(hit, start)).toEqual(["right_punch"]);
});
it("maps a mirrored rear straight and clears motion history on a hand switch", () => {
  const d = new MotionDetector();
  const g = guard();
  d.calibrate(g);
  d.update(g, 0);
  d.update(g, 40);
  d.resetHands();
  const a = cameraHands(g, true)!;
  const b = cameraHands(attack(0, "punch"), true)!;
  expect(
    [a, a, b, b].map((f, i) => d.update(f, i * 40 + 80).punch).filter(Boolean),
  ).toEqual(["right_punch"]);
  expect(cameraHands(a, true)).toEqual(g);
});
it("does not auto-punch for simultaneous gloved motion", () => {
  const hit = attack(0, "punch");
  const r = attack(1, "punch");
  hit[14] = r[14];
  hit[16] = r[16];
  expect(recognize(hit)).toEqual([]);
});
it("keeps weaving direction independent of punch remapping", () => {
  const d = new MotionDetector();
  const p = guard();
  d.calibrate(p);
  p[0].x = 0.38;
  expect(d.update(cameraHands(p, true), 100, true).stance).toBe("weave_left");
});
