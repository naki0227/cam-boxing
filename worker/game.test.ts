import { describe, expect, it } from "vitest";
import {
  apply,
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
    expect(apply(room, 0, "right_punch", 449, [true, true])).toBe(false);
    apply(room, 1, "neutral", 450, [true, true]);
    for (let i = 1; i <= 10; i++) {
      expect(apply(room, 0, "right_punch", i * 450, [true, true])).toBe(true);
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

  it("rejects unknown actions", () => {
    const room = createRoom("test", "pvp", 0);
    expect(apply(room, 0, "invalid", 0, [true, false])).toBe(false);
  });
});
