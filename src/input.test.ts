import { expect, it } from "vitest";
import { swipe, isPunch, readPad, keys } from "./input";

it("chooses the hand at contact and ignores tap jitter", () => {
  expect(swipe(false, 6, -4)).toBe("left_punch");
  expect(swipe(true, -22, 5)).toBe("right_punch");
  expect(swipe(false, 32, -6)).toBe("left_hook");
  expect(swipe(true, -50, -7)).toBe("right_hook");
  expect(swipe(false, 8, -27)).toBe("left_upper");
  expect(swipe(true, 17, -50)).toBe("right_upper");
  expect(swipe(false, 5, 48)).toBe("duck");
});
it("maps keyboard and gamepad attacks to the camera action vocabulary", () => {
  const pad = {
    axes: [0, 0],
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i < 6 })),
  };
  const attacks = Array.from(readPad(pad).values());
  expect(attacks.every(isPunch)).toBe(true);
  expect(attacks.sort()).toEqual(
    ["KeyJ", "KeyK", "KeyU", "KeyI", "KeyN", "KeyM"]
      .map((key) => keys[key])
      .sort(),
  );
  expect(isPunch("weave_right")).toBe(false);
});
it("filters analog drift and lets the stick return to neutral", () => {
  const stick = (x: number, y: number) =>
    Array.from(readPad({ buttons: [], axes: [x, y] }).values());
  expect(stick(0.1, -0.04)).toEqual([]);
  expect(stick(-1, 0)).toEqual(["step_left"]);
  expect(stick(1, 0)).toEqual(["step_right"]);
  expect(stick(0, 1)).toEqual(["duck"]);
});
