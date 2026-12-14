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
type Calibration = {
  noseY: number;
  shoulderX: number;
  width: number;
  headHeight: number;
};

const shoulders = [11, 12];
function visible(point: NormalizedLandmark | undefined, min = 0.35) {
  return (
    !!point &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Number.isFinite(point.z) &&
    (point.visibility ?? 1) >= min
  );
}
// MediaPipe normalizes x and depth by image width, but y by height.
export function inCameraUnits(
  points: Pose | undefined,
  width: number,
  height: number,
) {
  if (!points || !width || !height) return points;
  return points.map((point) => ({ ...point, y: (point.y * height) / width }));
}
// Remap complete arm chains together for mirrored camera drivers. This
// affects camera controls only. Leave video coordinates unchanged.
export function cameraHands(p: Pose | undefined, reverse: boolean) {
  if (!reverse || !p) return p;
  const out = p.slice();
  for (const i of [11, 13, 15, 17, 19, 21]) {
    if (i + 1 < p.length) {
      out[i] = p[i + 1];
      out[i + 1] = p[i];
    }
  }
  return out;
}
export function fistVisible(p: Pose, side: Hand) {
  return visible(p[15 + side], 0.35);
}
export function trackingHint(p: Pose | undefined, calibrated = false) {
  if (!hasShoulders(p))
    return calibrated ? "両肩を映してください" : "顔と両肩を映してください";
  if (!calibrated && !visible(p[0])) return "顔と両肩を映してください";
  if (distance(p[11], p[12]) < 0.075) return "少し近づいてください";
  const left = fistVisible(p, 0),
    right = fistVisible(p, 1);
  return left && right
    ? "両手を認識中"
    : left
      ? "左手を認識中"
      : right
        ? "右手を認識中"
        : "拳を顔の横へ";
}
const distance = (a: NormalizedLandmark, b: NormalizedLandmark) =>
  Math.hypot(a.x - b.x, a.y - b.y);

// Only setup and explicit face gestures need a measured nose.
export function validPose(points: Pose | undefined): points is Pose {
  return hasShoulders(points) && visible(points[0]);
}

export function canTrack(
  points: Pose | undefined,
  calibrated: boolean,
): points is Pose {
  return (
    hasShoulders(points) &&
    (visible(points[0]) ||
      (calibrated && (fistVisible(points, 0) || fistVisible(points, 1))))
  );
}

function hasShoulders(
  points: NormalizedLandmark[] | undefined,
): points is NormalizedLandmark[] {
  return (
    !!points &&
    points.length >= 17 &&
    shoulders.every((index) => visible(points[index]))
  );
}

type Pose = NormalizedLandmark[];
type Hand = 0 | 1;
type Sample = { time: number; pose: Pose };

// Compare the wrist and elbow with their own shoulder, not camera coordinates.
function travel(from: Pose, to: Pose, side: Hand, width: number) {
  const shoulder = 11 + side;
  const delta = (joint: number, axis: "x" | "y" | "z") =>
    ((to[joint]?.[axis] ?? 0) -
      to[shoulder][axis] -
      ((from[joint]?.[axis] ?? 0) - from[shoulder][axis])) /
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

function elbowTracked(p: Pose, side: Hand) {
  const e = p[13 + side];
  return visible(e, 0.4) && e.x >= 0 && e.x <= 1 && e.y >= 0;
}

// The hand may be coming straight at the lens, with almost no 2D travel.
// Check for perspective growth at two distinct fingertips, relative to shoulders.
function approaching(from: Pose, to: Pose, side: Hand, width: number) {
  const oldSpan = distance(from[11], from[12]),
    span = distance(to[11], to[12]);
  let count = 0;
  for (const finger of [17 + side, 19 + side, 21 + side]) {
    if (!visible(from[finger], 0.3) || !visible(to[finger], 0.3)) continue;
    const before = distance(from[finger], from[15 + side]) / oldSpan;
    const after = distance(to[finger], to[15 + side]) / span;
    if (
      before > 0.04 &&
      after > before * 1.19 &&
      after - before > 0.028 &&
      after < 0.8 &&
      to[11 + side].z - to[finger].z - (from[11 + side].z - from[finger].z) >
        0.065 * width
    )
      count++;
  }
  return count >= 2;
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
  const opposite = side === 0 ? 1 : 0;
  const other =
    fistVisible(from, opposite) && fistVisible(to, opposite)
      ? travel(from, to, opposite, width)
      : null;
  const wrist = to[15 + side],
    shoulder = to[11 + side],
    elbow = to[13 + side];
  // Only launch from the anatomical side of the guard. Ignore the return
  // from a cross and a sudden inversion of the shoulder labels.
  const direction = Math.sign(from[12 - side].x - from[11 + side].x);
  const center = (from[11].x + from[12].x) / 2;
  if (
    (from[15 + side].x - center) * direction > width * 0.07 ||
    (to[12 - side].x - to[11 + side].x) * direction <= 0
  )
    return null;
  // Raising both hands, moving towards the camera and crossed wrist IDs are not attacks.
  if (
    other &&
    ((other.rise > 0.3 && rise > 0.3) ||
      (Math.min(other.forward, forward) > 0.26 &&
        Math.abs(other.forward - forward) < 0.18) ||
      (Math.min(other.across, across) > 0.21 &&
        Math.max(other.forward, forward) < 0.32) ||
      (other.across > 0.3 && across > 0.3))
  )
    return null;
  // A close phone often crops both elbows. Require independent image-plane
  // evidence rather than turning noisy depth alone into a punch.
  const high = wrist.y < shoulder.y + width * 0.22;
  if (high) {
    const growth = forward > 0.18 && approaching(from, to, side, width);
    const driving =
      elbowTracked(from, side) &&
      elbowTracked(to, side) &&
      elbow.y <= shoulder.y + width * 0.28 &&
      (lift > 0.12 || drive > 0.1) &&
      wrist.z < elbow.z - width * 0.045;
    // Depth-dominant crosses can pass the screen center. Decide their
    // direction before looking at the horizontal arc of a hook.
    if (
      Math.abs(rise) < 0.37 &&
      Math.abs(across) < 0.58 &&
      (growth ||
        (forward > 0.32 &&
          forward > 1.25 * Math.abs(across) &&
          (driving || Math.abs(across) > 0.14)))
    )
      return side === 0 ? "left_punch" : "right_punch";

    if (
      across > 0.43 &&
      across > Math.abs(rise) * 1.2 &&
      (forward > 0.17 || (forward > 0.08 && driving))
    )
      return side === 0 ? "left_hook" : "right_hook";
    if (
      rise > 0.44 &&
      rise > Math.abs(across) &&
      forward > 0.1 &&
      wrist.y < to[0].y - width * 0.06
    )
      return side === 0 ? "left_upper" : "right_upper";
    const diagonallyForward =
      across > 0.14 && across < 0.44 && Math.abs(rise) < 0.31;
    if (
      forward > 0.23 &&
      diagonallyForward &&
      (driving || !elbowTracked(to, side) || forward > 0.34)
    )
      return side === 0 ? "left_punch" : "right_punch";
  }
  if (!elbowTracked(from, side) || !elbowTracked(to, side)) return null;
  // A tucked elbow means the fist is still protecting the face, even if
  // the depth estimates for the entire forearm change together.
  const atFace = distance(wrist, to[0]) < width * 0.97;
  if (atFace && elbow.y > shoulder.y + width * 0.28) return null;
  if (
    high &&
    across > 0.37 &&
    across > Math.abs(rise) &&
    forward > -0.16 &&
    lift > 0.1 &&
    (swing > 0.085 || drive > 0.1)
  )
    return side === 0 ? "left_hook" : "right_hook";
  if (
    high &&
    rise > 0.4 &&
    rise > Math.abs(across) &&
    forward > 0.13 &&
    lift > 0.16 &&
    (drive > 0.055 || forward > 0.24) &&
    wrist.y < to[0].y + width * 0.035
  )
    return side === 0 ? "left_upper" : "right_upper";
  // Use elbow lift OR elbow drive. Some cameras flatten depth, while
  // front-on punches often move the elbow very little in image space.
  const reach =
    forward > 0.26 &&
    (drive > 0.11 || lift > 0.14) &&
    wrist.z < elbow.z - width * 0.045;
  const extension =
    lift > 0.22 &&
    Math.abs(swing) > 0.09 &&
    forward > 0.095 &&
    Math.hypot(across, rise) > 0.14;
  if ((reach || extension) && Math.abs(rise) < 0.53 && Math.abs(across) < 0.54)
    return side === 0 ? "left_punch" : "right_punch";
  return null;
}

// When two wrists overlap MediaPipe can exchange their IDs. Correct only
// an unambiguous two-way swap, not a hook passing a stationary glove.
function continueHands(last: Pose, current: Pose, width: number) {
  if (![last, current].every((p) => fistVisible(p, 0) && fistVisible(p, 1)))
    return current;
  const cost = (i: number, j: number) =>
    Math.hypot(
      last[i].x -
        current[j].x -
        (last[11].x + last[12].x - current[11].x - current[12].x) / 2,
      last[i].y -
        current[j].y -
        (last[11].y + last[12].y - current[11].y - current[12].y) / 2,
    );
  if (
    cost(15, 15) - cost(15, 16) < width * 0.2 ||
    cost(16, 16) - cost(16, 15) < width * 0.2
  )
    return current;
  const result = current.slice();
  for (const i of [15, 17, 19, 21]) {
    if (i + 1 < current.length) {
      result[i] = current[i + 1];
      result[i + 1] = current[i];
    }
  }
  return result;
}

export class MotionDetector {
  private calibration: Calibration | null = null;
  private trail: Sample[] = [];
  private guarding = false;
  private recovery: (Pose | null)[] = [null, null];
  private lastPunch = -Infinity;

  resetHands() {
    this.trail = [];
    this.recovery = [null, null];
  }

  get calibrated() {
    return this.calibration !== null;
  }

  calibrate(points: NormalizedLandmark[]) {
    if (!validPose(points)) return false;
    const width = distance(points[11], points[12]);
    if (width < 0.075) return false;
    this.calibration = {
      noseY: points[0].y,
      headHeight: (points[11].y + points[12].y) / 2 - points[0].y,
      shoulderX: (points[11].x + points[12].x) / 2,
      width,
    };
    this.resetHands();
    this.guarding = false;
    this.lastPunch = -Infinity;
    return true;
  }

  update(
    raw: NormalizedLandmark[] | undefined,
    now: number,
    handsReversed = false,
  ): Motion {
    if (!this.calibration || !canTrack(raw, true)) {
      this.trail = [];
      return { stance: "neutral", punch: null, confidence: 0 };
    }
    const baseline = this.calibration;
    const width = baseline.width;
    // The virtual target is only for guard distance and strike height.
    // Don't feed it back to calibration, head gestures or the camera overlay.
    const faceSeen = visible(raw[0]);
    let points = faceSeen ? raw : raw.slice();
    if (!faceSeen)
      points[0] = {
        x: (raw[11].x + raw[12].x) / 2,
        y: (raw[11].y + raw[12].y) / 2 - baseline.headHeight,
        z: 0,
        visibility: 0,
      };
    const nearFace = [15, 16].every(
      (i) =>
        visible(points[i], 0.32) &&
        distance(points[i], points[0]) < width * (this.guarding ? 0.97 : 0.85),
    );
    this.guarding = nearFace;
    const duck = faceSeen && points[0].y - baseline.noseY > width * 0.36;
    const lean =
      ((points[0].x - (points[11].x + points[12].x) / 2) *
        Math.sign(points[12].x - points[11].x) *
        (handsReversed ? -1 : 1)) /
      width;
    let stance: Action = "neutral";
    const offset =
      (baseline.shoulderX - (points[11].x + points[12].x) / 2) / width;
    if (Math.abs(offset) > 0.33)
      stance = offset < 0 ? "step_left" : "step_right";
    else if (duck) stance = "duck";
    else if (faceSeen && lean < -0.28) stance = "weave_left";
    else if (faceSeen && lean > 0.28) stance = "weave_right";
    else if (nearFace) stance = "guard";

    const confidence = Math.min(
      ...shoulders.map((i) => points[i].visibility ?? 1),
    );
    const last = this.trail.at(-1);
    // Keep four observations at a low but regular frame rate. A sudden
    // interruption at a high frame rate must still discard the old pose.
    const previous = this.trail.at(-2);
    const earlier = this.trail.at(-3);
    const spacing =
      last && previous
        ? Math.max(
            last.time - previous.time,
            earlier ? previous.time - earlier.time : 0,
          )
        : 0;
    const maxGap = previous ? Math.min(225, Math.max(150, spacing * 3)) : 225;
    if (last && (now - last.time > maxGap || now <= last.time)) this.trail = [];
    // Keep defense available during partial occlusion, but collect a fresh
    // history before accepting any attack.
    if (distance(points[11], points[12]) < width * 0.48) {
      this.trail = [];
      return { stance, punch: null, confidence };
    }
    const windowMs = Math.min(650, Math.max(310, spacing * 3.5));
    this.trail = this.trail.filter((s) => now - s.time <= windowMs);
    const prev = this.trail.at(-1);
    let punch: Action | null = null;
    const candidates: {
      side: Hand;
      move: Action;
      home: Pose;
      score: number;
    }[] = [];
    if (prev) {
      points = continueHands(prev.pose, points, width);
      for (const side of [0, 1] as const) {
        if (!fistVisible(points, side) || !fistVisible(prev.pose, side))
          continue;
        const home = this.recovery[side];
        if (home) {
          const returned = (pose: Pose) => {
            const d = travel(home, pose, side, width);
            return (
              d.forward < 0.2 &&
              d.across < 0.32 &&
              (!elbowTracked(home, side) ||
                !elbowTracked(pose, side) ||
                d.lift < 0.18) &&
              d.rise < 0.4
            );
          };
          if (
            (returned(prev.pose) && returned(points)) ||
            now - this.lastPunch > 850
          )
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
          if (!fistVisible(a.pose, side) || !fistVisible(b.pose, side))
            continue;
          // Do not join an old guard to a newly recovered wrist.
          const reference = b.pose[15 + side].visibility ?? 1;
          if (
            this.trail
              .slice(i + 1)
              .some(
                (s) =>
                  !fistVisible(s.pose, side) ||
                  (reference - (s.pose[15 + side].visibility ?? 1) > 0.35 &&
                    (visible(s.pose[0]) ||
                      distance(s.pose[15 + side], s.pose[0]) > width * 0.55 ||
                      (s.pose[15 + side].visibility ?? 1) < 0.5)),
              )
          )
            continue;
          const candidate = strike(a.pose, points, side, width);
          if (
            !candidate ||
            strike(b.pose, points, side, width) !== candidate ||
            strike(a.pose, prev.pose, side, width) !== candidate ||
            strike(b.pose, prev.pose, side, width) !== candidate
          )
            continue;
          const { forward, across, rise } = travel(b.pose, points, side, width);
          const score = Math.max(0, forward) + 0.55 * Math.hypot(across, rise);
          candidates.push({ side, move: candidate, home: b.pose, score });
          break;
        }
      }
      candidates.sort((a, b) => b.score - a.score);
      const [best, second] = candidates;
      if (best && (!second || best.score > second.score * 1.3)) {
        punch = best.move;
        this.lastPunch = now;
        this.recovery[best.side] = best.home;
        this.trail = [];
      } else if (second) {
        // An ambiguous double motion must not turn into a late punch.
        this.trail = [];
      }
    }
    this.trail.push({
      time: now,
      pose: points.slice(0, 23).map((p) => ({ ...p })),
    });
    if (punch && stance === "guard") stance = "neutral";
    return { stance, punch, confidence };
  }
}

// Require a continuous hold. Tolerate brief tracking flicker.
export class Hold {
  private since = 0;
  private last = -Infinity;
  private fired = false;
  update(active: boolean, now: number) {
    if (!active && now - this.last < 90) return 0;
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
    width >= 0.075 &&
    (rematch
      ? [15, 16].every(
          (i) => visible(points[i]) && points[i].y < points[0].y - width * 0.25,
        )
      : [15, 16].some(
          (i) =>
            visible(points[i]) &&
            distance(points[i], points[0]) < width * 0.9 &&
            points[i].y > points[0].y - width * 0.2,
        ))
  );
}

export function finisher(move: Action) {
  if (move === "right_punch") return "閃光ストレート";
  const side = move.startsWith("left") ? "左" : "右";
  if (move.endsWith("_hook")) return side + "・旋風フック";
  if (move.endsWith("_upper")) return side + "・紅蓮アッパー";
  return moves[move];
}
