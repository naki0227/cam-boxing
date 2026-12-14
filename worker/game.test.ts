import { describe, expect, it } from "vitest";
import {
  apply,
  advance,
  authenticate,
  cpuAction,
  createRoom,
  join,
  setReady,
  snapshot,
} from "./game";

describe("room rules", () => {
  it("creates private credentials, allows only two players", () => {
    const room = createRoom("test", "pvp", 0);
    expect(authenticate(room, room.players[0].token)).toBe(0);
    expect(authenticate(room, "")).toBeNull();
    const second = join(room);
    expect(second).not.toBe(room.players[0].token);
    expect(authenticate(room, second ?? "")).toBe(1);
    expect(join(room)).toBeNull();
  });

  it("enforces cooldown, defense, disconnects and KO", () => {
    const room = createRoom("test", "pvp", 0);
    join(room);
    expect(apply(room, 0, "left_punch", 0, [true, false])).toBe(false);
    expect(apply(room, 1, "guard", 0, [true, true])).toBe(true);
    expect(apply(room, 0, "left_punch", 0, [true, true])).toBe(true);
    expect(room.players[1]?.hp).toBe(100);
    expect(apply(room, 0, "right_punch", 224, [true, true])).toBe(false);
    apply(room, 1, "neutral", 450, [true, true]);
    for (let i = 1; i <= 10; i++) {
      room.lastTick = (i - 1) * 750;
      advance(room, i * 750);
      expect(apply(room, 0, "right_punch", i * 750, [true, true])).toBe(true);
    }
    expect(snapshot(room, 1, [true, true], "right_punch")).toMatchObject({
      hp: [100, 0],
      ended: true,
      winner: 0,
      you: 1,
    });
    expect(apply(room, 0, "left_punch", 5000, [true, true])).toBe(false);
  });

  it("pauses CPU until ready and resets its rhythm", () => {
    const room = createRoom("test", "cpu", 0);
    expect(join(room)).toBeNull();
    expect(apply(room, 1, "left_punch", 0, [true, false])).toBe(false);
    expect(setReady(room, 1, true)).toBe(false);
    expect(setReady(room, 0, true)).toBe(true);
    expect(cpuAction(room)).toBe("neutral");
    expect(cpuAction(room)).toBe("guard");
    expect(apply(room, 1, "left_punch", 750, [true, false])).toBe(true);
    expect(room.players[0].hp).toBe(90);
    expect(setReady(room, 0, false)).toBe(true);
    expect(cpuAction(room)).toBe("neutral");
    expect(snapshot(room, 0, [true, false], "ready").ready).toBe(false);
  });

  it("matches lateral defense, command finishers and timed decisions", () => {
    const room = createRoom("match", "pvp", 0);
    join(room);
    room.lastTick = 0;
    const both: [boolean, boolean] = [true, true];
    apply(room, 1, "step_left", 0, both);
    apply(room, 0, "left_punch", 0, both);
    expect(room.players[1]?.hp).toBe(100);
    apply(room, 0, "right_hook", 250, both);
    expect(room.players[1]?.hp).toBe(90);
    apply(room, 1, "neutral", 500, both);
    for (const [i, action] of [
      "left_punch",
      "left_punch",
      "right_upper",
    ].entries())
      apply(room, 0, action, 500 + i * 250, both);
    expect(room.players[0].strike).toMatchObject({ special: true, damage: 26 });
    advance(room, 31000);
    expect(snapshot(room, 0, both, "tick").round).toBe(2);
    advance(room, 91000);
    expect(room).toMatchObject({ ended: true, winner: 0, reason: "DECISION" });
  });
  it("rejects unknown actions", () => {
    const room = createRoom("test", "pvp", 0);
    expect(apply(room, 0, "invalid", 0, [true, false])).toBe(false);
  });
});

import { MotionDetector } from "../src/motion";
it("plays a full 90-second CPU match with noisy guard and zero phantom hits", () => {
  const d = new MotionDetector();
  const points = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.32,
    z: 0,
    visibility: 0.99,
  }));
  points[0].y = 0.24;
  points[11].x = 0.65;
  points[12].x = 0.35;
  points[11].y = points[12].y = 0.45;
  points[13].y = points[14].y = 0.53;
  points[15].x = 0.6;
  points[16].x = 0.4;
  d.calibrate(points);
  const room = createRoom("guard", "cpu", 0);
  const players: [boolean, boolean] = [true, false];
  setReady(room, 0, true);
  room.lastTick = 0;
  for (let t = 0; t <= 90000; t += 50) {
    const frame = points.map((pt, i) => ({
      ...pt,
      x: pt.x + 0.012 * Math.cos(i * t),
      y: pt.y + 0.015 * Math.sin(i + t),
    }));
    frame[15].z = Math.floor(t / 200) % 2 ? -0.24 : 0;
    frame[16].z = 0.08 * Math.cos(t);
    const motion = d.update(frame, t);
    advance(room, t);
    apply(room, 0, motion.stance, t, players);
    if (motion.punch) apply(room, 0, motion.punch, t, players);
    if (t % 750 === 0) apply(room, 1, cpuAction(room), t, players);
  }
  expect(room.players[0].strike.seq).toBe(0);
  expect(room.players[1]?.hp).toBe(100);
  expect(room).toMatchObject({ ended: true, winner: -1, reason: "DECISION" });
});
