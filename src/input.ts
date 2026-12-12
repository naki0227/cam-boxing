import type { Action } from "./motion";

export const keys: Partial<Record<string, Action>> = {
  KeyJ: "left_punch",
  KeyK: "right_punch",
  KeyU: "left_hook",
  KeyI: "right_hook",
  KeyN: "left_upper",
  KeyM: "right_upper",
  KeyA: "step_left",
  ArrowLeft: "step_left",
  KeyD: "step_right",
  ArrowRight: "step_right",
  KeyS: "duck",
  ArrowDown: "duck",
  KeyQ: "weave_left",
  KeyE: "weave_right",
  Space: "guard",
};
const buttons: Partial<Record<number, Action>> = {
  2: "left_punch",
  0: "right_punch",
  3: "left_hook",
  1: "right_hook",
  4: "left_upper",
  5: "right_upper",
  6: "guard",
  7: "guard",
  14: "step_left",
  15: "step_right",
  13: "duck",
};
export function readPad(pad: {
  axes: readonly number[];
  buttons: readonly { pressed: boolean }[];
}) {
  const held = new Map<string, Action>();
  pad.buttons.forEach((button, i) => {
    const move = buttons[i];
    if (move && button.pressed) held.set("b" + i, move);
  });
  const [x, y] = pad.axes;
  if (y > 0.55) held.set("down", "duck");
  else if (x < -0.55) held.set("left", "step_left");
  else if (x > 0.55) held.set("right", "step_right");
  return held;
}
export function swipe(right: boolean, dx: number, dy: number): Action {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24)
    return right ? "right_punch" : "left_punch";
  if (Math.abs(dx) > Math.abs(dy)) return right ? "right_hook" : "left_hook";
  return dy < 0 ? (right ? "right_upper" : "left_upper") : "duck";
}
export function isPunch(action: Action) {
  return action.startsWith("left_") || action.startsWith("right_");
}

// Gamepad access may be disabled by the embedding browser. Keep the other
// controls available, and release held actions when the controller disappears.
export function gamepadState() {
  try {
    const device = Array.from(navigator.getGamepads?.() ?? []).find(
      (p) => p?.connected && p.mapping === "standard",
    );
    if (device) return readPad(device);
  } catch {
    /* Permissions Policy */
  }
  return new Map<string, Action>();
}
