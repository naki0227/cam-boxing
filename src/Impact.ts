import type { Strike } from "./App";

type Point = { x: number; y: number };
const noise = (i: number) => Math.abs(Math.sin(i * 73.732 + 16) * 34523) % 1;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
export function effects(host: HTMLElement) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;pointer-events:none";
  host.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  const path: (Point & { t: number })[] = [];
  let seq = -1,
    dirty = false;
  function glow(
    x: number,
    y: number,
    r: number,
    color: string,
    strength: number,
  ) {
    const radial = ctx.createRadialGradient(x, y, 0, x, y, r);
    radial.addColorStop(0, color);
    radial.addColorStop(1, color + "00");
    ctx.globalAlpha = clamp(strength);
    ctx.fillStyle = radial;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function line(
    a: Point,
    b: Point,
    width: number,
    color: string,
    opacity: number,
  ) {
    ctx.lineWidth = width;
    ctx.globalAlpha = clamp(opacity);
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  function draw(
    time: number,
    since: number,
    hitTime: number,
    player: Strike | undefined,
    hands: Point[],
    target: Point,
    ko: boolean,
  ) {
    const w = canvas.width,
      h = canvas.height,
      u = Math.min(w, h);
    if (dirty) {
      ctx.clearRect(0, 0, w, h);
      dirty = false;
    }
    if (!player?.seq || since > 1100) return;
    if (player.seq !== seq) {
      path.length = 0;
      seq = player.seq;
    }
    const left = player.move.startsWith("left");
    const hand = hands[left ? 0 : 1];
    const rising = player.move.endsWith("upper"),
      hook = player.move.endsWith("hook");
    const special = player.special;
    const power = ko
      ? 1.55
      : special
        ? 1.32
        : player.counter
          ? 1.12
          : Math.min(1, 0.62 + player.combo * 0.095);
    const color = special
      ? rising
        ? "#ff4913"
        : hook
          ? "#ae42ff"
          : "#14baff"
      : "#ffab39";
    const hot = special
      ? rising
        ? "#ffcf4b"
        : hook
          ? "#f9baff"
          : "#c6ffff"
      : "#fffbd6";
    const elapsed = since - hitTime;
    const alpha = clamp(
      1 - Math.max(0, elapsed) / (ko ? 760 : special ? 570 : 330),
    );
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    dirty = true;
    if (player.jabs === 2 && since < 720) {
      for (const p of hands) {
        glow(p.x, p.y, u * 0.21, "#ff960c", 0.24);
        for (let i = 0; i < 16; i++) {
          const a = i * 2.4 + time * 0.005,
            r = u * (0.092 + 0.048 * noise(i));
          const x = p.x + Math.cos(a) * r,
            y = p.y + Math.sin(a) * r;
          line(
            { x, y },
            { x: x + Math.sin(a) * u * 0.017, y: y - Math.cos(a) * u * 0.017 },
            u * 0.004,
            "#ffcf58",
            0.93,
          );
        }
      }
    }
    if (since <= hitTime + 110) path.push({ ...hand, t: time });
    while (path.length && time - path[0].t > (special ? 290 : 95)) path.shift();
    if (special && alpha > 0) {
      const origin = path.length ? path[path.length - 1] : target;
      if (rising) {
        // Tapering flame tongues curl up from the glove and its wake.
        for (let i = 0; i < 58; i++) {
          const age = (time * 0.002 + noise(i)) % 1;
          const base = path[Math.floor(noise(i + 32) * path.length)] ?? origin;
          const x =
            base.x +
            (noise(i + 75) - 0.5) * u * 0.23 +
            Math.sin(9 * age + i) * u * 0.029;
          const y = base.y + (0.09 - age * 0.43) * u;
          const r = u * (0.013 + noise(i) * 0.036) * (1 - age * 0.74);
          glow(x, y, r * 2.2, "#ff2600", 0.64 * alpha * (1 - age));
          ctx.globalAlpha = alpha * (1 - age) * 0.82;
          ctx.fillStyle = i % 3 === 0 ? "#ffcd29" : "#f63b00";
          ctx.beginPath();
          ctx.moveTo(x - r, y);
          ctx.quadraticCurveTo(x + r, y - r, x + Math.sin(i) * r, y - r * 4);
          ctx.quadraticCurveTo(x + r * 1.5, y + r, x - r, y);
          ctx.fill();
        }
      } else if (hook) {
        const direction = left ? -1 : 1;
        for (let i = 0; i < 7; i++) {
          ctx.globalAlpha = alpha * (i === 0 ? 0.95 : 0.46);
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y + i * u * 0.009);
          ctx.quadraticCurveTo(
            origin.x + u * direction * 0.65,
            origin.y - u * (0.23 + i * 0.011),
            origin.x + u * direction * 0.58,
            origin.y + u * 0.17,
          );
          ctx.strokeStyle = i === 0 ? hot : color;
          ctx.lineWidth = u * (i === 1 ? 0.028 : 0.005);
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < 7; i++) {
          let p = origin;
          const a = i * 0.88 + time * 0.003;
          for (let k = 1; k <= 10; k++) {
            const r = u * k * 0.049,
              jitter =
                (noise(Math.floor(time / 46) + k + i * 13) - 0.5) * u * 0.065;
            const next = {
              x: origin.x + Math.cos(a) * r + jitter,
              y: origin.y + Math.sin(a) * r + jitter * 0.63,
            };
            line(p, next, u * 0.014, color, 0.43 * alpha);
            line(p, next, u * 0.003, hot, alpha * (1 - k * 0.039));
            p = next;
          }
        }
      }
      glow(origin.x, origin.y, u * 0.27, color, 0.58 * alpha);
    }
    for (let i = 1; i < path.length; i++) {
      line(
        path[i - 1],
        path[i],
        u * (special ? 0.083 : 0.039),
        color,
        (i / path.length) * 0.34,
      );
      line(path[i - 1], path[i], u * 0.009, hot, (i / path.length) * 0.7);
    }
    if (player.hit && elapsed >= 0 && alpha > 0) {
      const { x, y } = target;
      const progress = 1 - alpha;
      glow(x, y, u * 0.27 * power, color, 0.69 * alpha * alpha);
      glow(x, y, u * 0.084 * power, "#fff7cb", alpha * alpha);
      for (let i = 0; i < Math.floor(41 * power); i++) {
        const a = i * 2.4 + seq,
          speed = noise(i + 11);
        const r =
          u * (0.033 + Math.sqrt(progress) * (0.12 + 0.36 * speed)) * power;
        const len = u * (0.008 + speed * 0.12) * alpha * power;
        const dx = Math.cos(a),
          dy = Math.sin(a);
        const end = {
          x: x + dx * r,
          y: y + dy * r + progress * progress * u * 0.18,
        };
        line(
          end,
          { x: end.x - dx * len, y: end.y - dy * len },
          u * (0.002 + noise(i) * 0.008) * alpha,
          i % 3 ? hot : color,
          alpha,
        );
      }
      if (special || ko || player.counter) {
        ctx.globalAlpha = alpha * 0.78;
        for (let i = 0; i < 70; i++) {
          const a = i * 2.4,
            r = (0.38 + noise(i) * 0.34 + progress * 0.15) * u;
          ctx.fillStyle = i % 4 ? color : hot;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
          for (const d of [-0.008, 0.008])
            ctx.lineTo(
              x + Math.cos(a + d) * w * 2,
              y + Math.sin(a + d) * w * 2,
            );
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
  return { canvas, draw };
}
