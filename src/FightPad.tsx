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
    const directional = new Set<number>();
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
      const button = pad.querySelector<HTMLButtonElement>(
        action.startsWith("left") ? "[data-side=left]" : "[data-side=right]",
      );
      if (button && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        button.animate?.(
          [
            {
              transform: "translateY(5px) scale(.91)",
              filter: "brightness(1.65)",
            },
            { transform: "none", filter: "none" },
          ],
          { duration: 180 },
        );
      }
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
      const onDpad = el === pad && (e.target as Element).closest(".defend");
      if (el === pad && !target && !onDpad) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const id = "p" + e.pointerId;
      const action = target?.dataset.action as Action | undefined;
      if (onDpad) {
        directional.add(e.pointerId);
        if (action) press(id, action);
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
      // Keep a thumb on the pad while rolling from a step into guard or duck.
      if (directional.has(e.pointerId)) {
        const target = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest<HTMLButtonElement>("[data-action]");
        const id = "p" + e.pointerId;
        if (target && pad.contains(target))
          press(id, target.dataset.action as Action);
        else release(id);
        return;
      }
      const g = gestures.get(e.pointerId);
      if (!g || g.held) return;
      const dx = e.clientX - g.x,
        dy = e.clientY - g.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 24) clearTimeout(g.timer);
      const button = pad.querySelector<HTMLButtonElement>(
        g.right ? "[data-side=right]" : "[data-side=left]",
      );
      if (button) button.dataset.aim = swipe(g.right, dx, dy).split("_").pop();
    }
    function end(e: PointerEvent) {
      directional.delete(e.pointerId);
      const g = gestures.get(e.pointerId);
      const id = "p" + e.pointerId;
      if (g) {
        clearTimeout(g.timer);
        gestures.delete(e.pointerId);
        const button = pad.querySelector<HTMLButtonElement>(
          g.right ? "[data-side=right]" : "[data-side=left]",
        );
        if (button) delete button.dataset.aim;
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
      pad
        .querySelectorAll<HTMLElement>("[data-aim]")
        .forEach((el) => delete el.dataset.aim);
      directional.clear();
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
      <div className="defend" aria-label="フットワーク">
        {(
          [
            ["step_left", "左ステップ", "A"],
            ["duck", "ダック", "S"],
            ["guard", "ガード", "SPACE"],
            ["step_right", "右ステップ", "D"],
          ] as const
        ).map(([action, title, key]) => (
          <button
            key={action}
            data-action={action}
            aria-label={title}
            aria-pressed={stance === action}
            className="secondary"
          >
            <svg viewBox="0 0 32 32" aria-hidden="true">
              {action === "guard" ? (
                <path d="M16 2 29 7v8c0 8-7 13-13 16C10 28 3 23 3 15V7zm0 5v19c5-3 9-7 9-12v-4z" />
              ) : (
                <path d="M2 9h8l6 6 6-6h8L16 24z" />
              )}
            </svg>
            {action === "guard" || action === "duck" ? (
              <span>{title}</span>
            ) : null}
            <kbd>{key}</kbd>
          </button>
        ))}
      </div>
      <div className="strikes" aria-label="パンチ">
        {(["left", "right"] as const).map((side) => {
          const left = side === "left";
          const title = left ? "ジャブ" : "ストレート";
          return (
            <button
              key={side}
              data-side={side}
              aria-label={title}
              aria-describedby="strike-guide"
              className="secondary"
            >
              <svg viewBox="0 0 56 54" aria-hidden="true">
                <path d="M10 34C3 27 3 16 9 9 15 2 30 1 39 6c6 4 8 11 6 17-4-2-8-2-12 2l-5 6-11-3 11 8 9-9c7-6 14 1 10 7l-7 7zM9 37l30 7-2 9-31-7z" />
                <path d="M11 21Q11 7 29 8Q15 10 11 21" fill="#191921" />
              </svg>
              <span>{title}</span>
              <kbd>{left ? "J" : "K"}</kbd>
            </button>
          );
        })}
      </div>
      <p id="strike-guide">
        <span>↑ アッパー</span>
        <span>↔ フック</span>
        <span>長押し ガード</span>
      </p>
    </div>
  );
}
