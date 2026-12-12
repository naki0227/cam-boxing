import { useEffect, useRef, type RefObject } from "react";
import { isPunch, keys, gamepadState, swipe } from "./input";
import type { Action } from "./motion";

type Props = {
  ring: RefObject<HTMLElement | null>;
  input: (action: Action) => void;
  stance: Action;
};
export function FightPad({ ring, input, stance }: Props) {
  const controls = useRef<HTMLDivElement>(null);
  const handler = useRef(input);
  useEffect(() => {
    handler.current = input;
  });
  useEffect(() => {
    const panel = ring.current!,
      pad = controls.current!;
    const defenses = new Map<string, Action>();
    const gestures = new Map<
      number,
      { x: number; y: number; right: boolean; timer: number; held: boolean }
    >();
    let stance: Action = "neutral",
      last = -Infinity,
      reset = 0,
      raf = 0,
      focused = true;
    let previous = new Map<string, Action>();
    function update() {
      const next = Array.from(defenses.values()).pop() ?? "neutral";
      if (next === stance) return;
      stance = next;
      handler.current(next);
    }
    function press(id: string, action: Action) {
      if (!isPunch(action)) {
        defenses.set(id, action);
        update();
        return;
      }
      const now = performance.now();
      if (now - last < 260) return;
      last = now;
      handler.current(action);
      clearTimeout(reset);
      reset = window.setTimeout(() => handler.current(stance), 240);
    }
    function release(id: string) {
      defenses.delete(id);
      update();
    }
    function keydown(e: KeyboardEvent) {
      const action = keys[e.code];
      if (
        !action ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement
      )
        return;
      e.preventDefault();
      if (!e.repeat) press(e.code, action);
    }
    function keyup(e: KeyboardEvent) {
      release(e.code);
    }
    function down(e: PointerEvent) {
      if (e.button !== 0 && e.button !== 2) return;
      const el = e.currentTarget as HTMLElement;
      const target = (e.target as HTMLElement).closest<HTMLButtonElement>(
        "button",
      );
      if (el === pad && !target) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const id = "p" + e.pointerId;
      const action = target?.dataset.action as Action | undefined;
      if (action) {
        press(id, action);
        return;
      }
      const box = el.getBoundingClientRect();
      const right = target
        ? target.dataset.side === "right"
        : e.pointerType === "mouse"
          ? e.button === 2
          : e.clientX > box.left + box.width / 2;
      const gesture = {
        x: e.clientX,
        y: e.clientY,
        right,
        timer: 0,
        held: false,
      };
      gesture.timer = window.setTimeout(() => {
        gesture.held = true;
        press(id, "guard");
      }, 320);
      gestures.set(e.pointerId, gesture);
    }
    function move(e: PointerEvent) {
      const g = gestures.get(e.pointerId);
      if (
        g &&
        !g.held &&
        Math.max(Math.abs(e.clientX - g.x), Math.abs(e.clientY - g.y)) >= 24
      )
        clearTimeout(g.timer);
    }
    function end(e: PointerEvent) {
      const g = gestures.get(e.pointerId);
      const id = "p" + e.pointerId;
      if (g) {
        clearTimeout(g.timer);
        gestures.delete(e.pointerId);
        if (e.type === "pointerup" && !g.held) {
          const action = swipe(g.right, e.clientX - g.x, e.clientY - g.y);
          if (action === "duck") {
            const token = "swipe" + e.pointerId;
            press(token, action);
            window.setTimeout(() => release(token), 360);
          } else press(id, action);
        }
      }
      release(id);
    }
    function activate(e: MouseEvent) {
      if (e.detail !== 0) return;
      const el = (e.target as HTMLElement).closest("button");
      if (!el) return;
      const action = el.dataset.action as Action | undefined;
      if (action) {
        press("accessible", action);
        window.setTimeout(() => release("accessible"), 360);
      } else
        press(
          "accessible",
          el.dataset.side === "right" ? "right_punch" : "left_punch",
        );
    }
    function poll() {
      if (focused && !document.hidden) {
        const next = gamepadState();
        for (const id of previous.keys()) if (!next.has(id)) release(id);
        for (const [id, action] of next)
          if (!previous.has(id)) press(id, action);
        previous = next;
      }
      raf = requestAnimationFrame(poll);
    }
    const clear = () => {
      clearTimeout(reset);
      gestures.forEach((g) => clearTimeout(g.timer));
      gestures.clear();
      defenses.clear();
      previous.clear();
      stance = "neutral";
      handler.current(stance);
    };
    const blur = () => {
      focused = false;
      clear();
    };
    const focus = () => {
      focused = true;
    };
    const visibility = () => (document.hidden ? blur() : focus());
    const menu = (e: Event) => e.preventDefault();
    const events = new AbortController();
    const options = { signal: events.signal };
    for (const el of [panel, pad]) {
      el.addEventListener("pointerdown", down, options);
      el.addEventListener("pointermove", move, options);
      for (const event of [
        "pointerup",
        "pointercancel",
        "lostpointercapture",
      ] as const)
        el.addEventListener(event, end, options);
      el.addEventListener("contextmenu", menu, options);
    }
    pad.addEventListener("click", activate, options);
    window.addEventListener("keydown", keydown, options);
    window.addEventListener("keyup", keyup, options);
    window.addEventListener("blur", blur, options);
    window.addEventListener("focus", focus, options);
    document.addEventListener("visibilitychange", visibility, options);
    poll();
    return () => {
      events.abort();
      cancelAnimationFrame(raf);
      clear();
    };
  }, [ring]);
  return (
    <div className="fightPad" ref={controls}>
      <div className="strikes">
        {(["left", "right"] as const).map((side) => (
          <button key={side} data-side={side}>
            <kbd>{side === "left" ? "J" : "K"}</kbd>
            {side === "left" ? "ジャブ" : "ストレート"}
          </button>
        ))}
      </div>
      <div className="defend">
        {(
          [
            ["step_left", "← 左"],
            ["duck", "ダック"],
            ["guard", "ガード"],
            ["step_right", "右 →"],
          ] as const
        ).map(([action, title]) => (
          <button
            key={action}
            data-action={action}
            aria-pressed={stance === action}
          >
            {title}
          </button>
        ))}
      </div>
      <p>横スワイプでフック · 上でアッパー · 長押しでガード</p>
    </div>
  );
}
