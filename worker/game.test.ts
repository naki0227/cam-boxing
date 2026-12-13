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
