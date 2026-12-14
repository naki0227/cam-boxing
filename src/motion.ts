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

type Pose = NormalizedLandmark[];
type Hand = 0 | 1;
type Sample = { time: number; pose: Pose };

// Compare the wrist and elbow with their own shoulder, not camera coordinates.
function travel(from: Pose, to: Pose, side: Hand, width: number) {
  const shoulder = 11 + side;
  const delta = (joint: number, axis: "x" | "y" | "z") =>
    (to[joint][axis] -
      to[shoulder][axis] -
      (from[joint][axis] - from[shoulder][axis])) /
    width;
  const inward = Math.sign(from[12 - side].x - from[shoulder].x);
  return {
    across: delta(15 + side, "x") * inward,
    rise: -delta(15 + side, "y"),
    forward: -delta(15 + side, "z"),
    lift: -delta(13 + side, "y"),
    drive: -delta(13 + side, "z"),
    swing: delta(13 + side, "x") * inward,
  };
}

function strike(
  from: Pose,
  to: Pose,
  side: Hand,
  width: number,
): Action | null {
  const { across, rise, forward, lift, drive, swing } = travel(
    from,
    to,
    side,
    width,
  );
  const other = travel(from, to, side === 0 ? 1 : 0, width);
  const wrist = to[15 + side],
    shoulder = to[11 + side],
    elbow = to[13 + side];
  // Raising both hands, moving towards the camera and crossed wrist IDs are not attacks.
  if (
    (other.rise > 0.3 && rise > 0.3) ||
    (other.forward > 0.32 && forward > 0.32) ||
    (other.across > 0.3 && across > 0.3)
  )
    return null;
  // A tucked elbow means the fist is still protecting the face, even if
  // the depth estimates for the entire forearm change together.
  if (
    distance(wrist, to[0]) < width * 0.97 &&
    elbow.y > shoulder.y + width * 0.23
  )
    return null;
  const high = wrist.y < shoulder.y + width * 0.15;
  if (
    high &&
    across > 0.52 &&
    across > Math.abs(rise) &&
    forward > -0.1 &&
    lift > 0.17 &&
    (swing > 0.12 || drive > 0.15)
  )
    return side === 0 ? "left_hook" : "right_hook";
  if (
    high &&
    rise > 0.55 &&
    rise > Math.abs(across) &&
    forward > 0.23 &&
    lift > 0.24 &&
    drive > 0.1 &&
    wrist.y < to[0].y - width * 0.05
  )
    return side === 0 ? "left_upper" : "right_upper";
  // Monocular depth can jump when a fist covers the face. Only a coordinated
  // elbow drive and lift can take a straight out of a closed guard.
  if (
    forward > 0.46 &&
    drive > 0.16 &&
    lift > 0.12 &&
    wrist.z < elbow.z - width * 0.1 &&
    Math.abs(rise) < 0.48 &&
    Math.abs(across) < 0.5
  )
    return side === 0 ? "left_punch" : "right_punch";
  return null;
}

export class MotionDetector {
  private calibration: Calibration | null = null;
  private trail: Sample[] = [];
  private guarding = false;
  private recovery: (Pose | null)[] = [null, null];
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
    this.trail = [];
    this.guarding = false;
    this.recovery = [null, null];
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
      (i) =>
        distance(points[i], points[0]) < width * (this.guarding ? 0.97 : 0.85),
    );
    this.guarding = nearFace;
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

    const confidence = Math.min(
      ...required.map((i) => points[i].visibility ?? 1),
    );
    const last = this.trail.at(-1);
    if (last && (now - last.time > 130 || now <= last.time)) this.trail = [];
    // Keep defense available during partial occlusion, but collect a fresh
    // history before accepting any attack.
    if (confidence < 0.75 || distance(points[11], points[12]) < width * 0.6) {
      this.trail = [];
      return { stance, punch: null, confidence };
    }
    this.trail = this.trail.filter((s) => now - s.time <= 310);
    const prev = this.trail.at(-1);
    let punch: Action | null = null;
    if (prev) {
      for (const side of [0, 1] as const) {
        const home = this.recovery[side];
        if (home) {
          const returned = (pose: Pose) => {
            const d = travel(home, pose, side, width);
            return (
              d.forward < 0.29 &&
              d.across < 0.32 &&
              d.lift < 0.18 &&
              d.rise < 0.4
            );
          };
          if (returned(prev.pose) && returned(points))
            this.recovery[side] = null;
          continue;
        }
        if (now - this.lastPunch < 260) continue;
        // Two samples at each end prevent a single tracking glitch (including
        // a bad starting point) from becoming a punch.
        for (let i = 1; i < this.trail.length - 1; i++) {
          const a = this.trail[i - 1],
            b = this.trail[i];
          if (now - b.time < 55) break;
          const candidate = strike(a.pose, points, side, width);
          if (
            !candidate ||
            strike(b.pose, points, side, width) !== candidate ||
            strike(a.pose, prev.pose, side, width) !== candidate ||
            strike(b.pose, prev.pose, side, width) !== candidate
          )
            continue;
          punch = candidate;
          this.lastPunch = now;
          this.recovery[side] = b.pose;
          this.trail = [];
          break;
        }
        if (punch) break;
      }
    }
    this.trail.push({
      time: now,
      pose: points.slice(0, 17).map((p) => ({ ...p })),
    });
    if (punch && stance === "guard") stance = "neutral";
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
