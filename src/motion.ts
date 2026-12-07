import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

export type Action =
  | "neutral"
  | "guard"
  | "duck"
  | "weave_left"
  | "weave_right"
  | "left_punch"
  | "right_punch";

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
  private previous: NormalizedLandmark[] | null = null;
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
    this.previous = points.map((point) => ({ ...point }));
    this.lastPunch = -Infinity;
    return true;
  }

  update(points: NormalizedLandmark[] | undefined, now: number): Motion {
    if (!validPose(points) || !this.calibration) {
      this.previous = null;
      return { stance: "neutral", punch: null, confidence: 0 };
    }
    const baseline = this.calibration;
    const width = baseline.width;
    const nearFace = [15, 16].every(
      (i) => distance(points[i], points[0]) < width * 0.85,
    );
    const duck = points[0].y - baseline.noseY > width * 0.36;
    const lean = (points[0].x - (points[11].x + points[12].x) / 2) / width;
    let stance: Action = "neutral";
    if (duck) stance = "duck";
    else if (nearFace) stance = "guard";
    else if (lean < -0.28) stance = "weave_left";
    else if (lean > 0.28) stance = "weave_right";

    let punch: Action | null = null;
    if (this.previous && now - this.lastPunch >= 450) {
      for (const [shoulder, elbow, wrist, action] of [
        [11, 13, 15, "left_punch"],
        [12, 14, 16, "right_punch"],
      ] as const) {
        const extension = angle(points[shoulder], points[elbow], points[wrist]);
        const advance = this.previous[wrist].z - points[wrist].z;
        if (extension > 145 && advance > 0.07) {
          punch = action;
          this.lastPunch = now;
          break;
        }
      }
    }
    this.previous = points.map((point) => ({ ...point }));
    const confidence = Math.min(
      ...required.map((i) => points[i].visibility ?? 1),
    );
    return { stance, punch, confidence };
  }
}
