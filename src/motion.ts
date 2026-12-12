import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

export type Action =
  | "neutral"
  | "guard"
  | "duck"
  | "weave_left"
  | "weave_right"
  | "left_punch"
  | "right_punch"
  | "left_hook"
  | "right_hook"
  | "left_upper"
  | "right_upper"
  | "step_left"
  | "step_right";
export const moves: Record<Action, string> = {
  neutral: "構える",
  guard: "ガード",
  duck: "ダック",
  weave_left: "左ウィーブ",
  weave_right: "右ウィーブ",
  step_left: "← 左ステップ",
  step_right: "右ステップ →",
  left_punch: "ジャブ",
  right_punch: "ストレート",
  left_hook: "左フック",
  right_hook: "右フック",
  left_upper: "左アッパー",
  right_upper: "右アッパー",
};

export type Motion = {
  stance: Action;
  punch: Action | null;
  confidence: number;
};
type Calibration = { noseY: number; shoulderX: number; width: number };

const required = [0, 11, 12, 13, 14, 15, 16];
const distance = (a: NormalizedLandmark, b: NormalizedLandmark) =>
  Math.hypot(a.x - b.x, a.y - b.y);

function angle(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark,
) {
  const ax = a.x - b.x;
  const ay = a.y - b.y;
  const cx = c.x - b.x;
  const cy = c.y - b.y;
  const cosine =
    (ax * cx + ay * cy) / (Math.hypot(ax, ay) * Math.hypot(cx, cy) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cosine))) * 180) / Math.PI;
}

export function validPose(
  points: NormalizedLandmark[] | undefined,
): points is NormalizedLandmark[] {
  return (
    !!points &&
    points.length >= 17 &&
    required.every((index) => {
      const point = points[index];
      return (
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        Number.isFinite(point.z) &&
        (point.visibility ?? 1) >= 0.55
      );
    })
  );
}

export class MotionDetector {
  private calibration: Calibration | null = null;
  private trail: { time: number; pose: NormalizedLandmark[] }[] = [];
  private lastPunch = -Infinity;

  get calibrated() {
    return this.calibration !== null;
  }

  calibrate(points: NormalizedLandmark[]) {
    if (!validPose(points)) return false;
    const width = distance(points[11], points[12]);
    if (width < 0.1) return false;
    this.calibration = {
      noseY: points[0].y,
      shoulderX: (points[11].x + points[12].x) / 2,
      width,
    };
    this.trail = [{ time: NaN, pose: points.slice() }];
    this.lastPunch = -Infinity;
    return true;
  }

  update(points: NormalizedLandmark[] | undefined, now: number): Motion {
    if (!validPose(points) || !this.calibration) {
      this.trail = [];
      return { stance: "neutral", punch: null, confidence: 0 };
    }
    const baseline = this.calibration;
    const width = baseline.width;
    const nearFace = [15, 16].every(
      (i) => distance(points[i], points[0]) < width * 0.85,
    );
    const duck = points[0].y - baseline.noseY > width * 0.36;
    const lean =
      ((points[0].x - (points[11].x + points[12].x) / 2) *
        Math.sign(points[12].x - points[11].x)) /
      width;
    let stance: Action = "neutral";
    const offset =
      (baseline.shoulderX - (points[11].x + points[12].x) / 2) / width;
    if (Math.abs(offset) > 0.33)
      stance = offset < 0 ? "step_left" : "step_right";
    else if (duck) stance = "duck";
    else if (lean < -0.28) stance = "weave_left";
    else if (lean > 0.28) stance = "weave_right";
    else if (nearFace) stance = "guard";

    let punch: Action | null = null;
    // Measure short wrist paths in shoulder coordinates, cancelling whole-body motion.
    this.trail = this.trail.filter(
      (sample) => !Number.isFinite(sample.time) || now - sample.time <= 190,
    );
    if (this.trail.length && now - this.lastPunch >= 260) {
      const prev = this.trail[0].pose;
      for (const [shoulder, elbow, wrist, side] of [
        [11, 13, 15, "left"],
        [12, 14, 16, "right"],
      ] as const) {
        const hand = points[wrist],
          origin = points[shoulder];
        const delta = (axis: "x" | "y" | "z") =>
          (hand[axis] -
            origin[axis] -
            prev[wrist][axis] +
            prev[shoulder][axis]) /
          width;
        const rise = -delta("y"),
          advance = -delta("z");
        const inward =
          delta("x") * Math.sign(points[23 - shoulder].x - origin.x);
        const extension = angle(origin, points[elbow], hand);
        // A fist travelling straight towards the lens can look bent in 2D.
        const foreshortened =
          advance > 0.55 &&
          hand.z < points[elbow].z &&
          Math.hypot(rise, inward) < 0.4;
        if ((extension > 145 && advance > 0.23) || foreshortened)
          punch = side === "left" ? "left_punch" : "right_punch";
        else if (
          extension < 145 &&
          advance > 0.08 &&
          rise > 0.47 &&
          rise > Math.abs(inward) &&
          hand.y < origin.y
        )
          punch = side === "left" ? "left_upper" : "right_upper";
        else if (
          extension < 150 &&
          inward > 0.48 &&
          inward > Math.abs(rise) &&
          hand.y < origin.y + width * 0.2 &&
          advance > -0.08
        )
          punch = side === "left" ? "left_hook" : "right_hook";
        if (punch) {
          this.lastPunch = now;
          break;
        }
      }
    }
    this.trail = this.trail.filter((s) => Number.isFinite(s.time));
    this.trail.push({ time: now, pose: points.slice() });
    const confidence = Math.min(
      ...required.map((i) => points[i].visibility ?? 1),
    );
    return { stance, punch, confidence };
  }
}

// Require a continuous hold. A dropped frame or a released gesture cancels it.
export class Hold {
  private since = 0;
  private last = -Infinity;
  private fired = false;
  update(active: boolean, now: number) {
    if (!active || now - this.last > 300) {
      this.since = now;
      this.fired = false;
    }
    this.last = active ? now : -Infinity;
    if (!active || this.fired) return 0;
    const value = Math.min(1, (now - this.since) / 1200);
    if (value === 1) this.fired = true;
    return value;
  }
}
export function gesture(
  points: NormalizedLandmark[] | undefined,
  rematch: boolean,
) {
  if (!validPose(points)) return false;
  const width = distance(points[11], points[12]);
  return (
    width >= 0.1 &&
    [15, 16].every((i) =>
      rematch
        ? points[i].y < points[0].y - width * 0.25
        : distance(points[i], points[0]) < width * 0.75 &&
          points[i].y > points[0].y - width * 0.2,
    )
  );
}

export function finisher(move: Action) {
  if (move === "right_punch") return "閃光ストレート";
  const side = move.startsWith("left") ? "左" : "右";
  if (move.endsWith("_hook")) return side + "・旋風フック";
  if (move.endsWith("_upper")) return side + "・紅蓮アッパー";
  return moves[move];
}
