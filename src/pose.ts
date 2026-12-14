import {
  FilesetResolver,
  PoseLandmarker,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";

const version = "1.3.0";
const wasm = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${version}/wasm`;
const model =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export async function createPoseTracker() {
  const fileset = await FilesetResolver.forVisionTasks(wasm);
  const options = {
    baseOptions: { modelAssetPath: model },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.42,
    minPosePresenceConfidence: 0.42,
    minTrackingConfidence: 0.42,
  } as const;
  let landmarker: PoseLandmarker;
  try {
    landmarker = await PoseLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "GPU" },
    });
  } catch {
    landmarker = await PoseLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "CPU" },
    });
  }
  return {
    detect(
      video: HTMLVideoElement,
      timestamp: number,
    ): NormalizedLandmark[] | undefined {
      return landmarker.detectForVideo(video, timestamp).landmarks[0];
    },
    close() {
      landmarker.close();
    },
  };
}

export type PoseTracker = Awaited<ReturnType<typeof createPoseTracker>>;

const links = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
];

export function drawSkeleton(
  canvas: HTMLCanvasElement,
  points: NormalizedLandmark[] | undefined,
) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);
  if (!points) return;
  context.strokeStyle = "#6af4d0";
  context.fillStyle = "#6af4d0";
  context.lineWidth = 3;
  for (const [a, b] of links) {
    if (
      (points[a].visibility ?? 1) < 0.35 ||
      (points[b].visibility ?? 1) < 0.35
    )
      continue;
    context.beginPath();
    context.moveTo(points[a].x * width, points[a].y * height);
    context.lineTo(points[b].x * width, points[b].y * height);
    context.stroke();
  }
  for (const index of [0, 11, 12, 13, 14, 15, 16]) {
    const point = points[index];
    if ((point.visibility ?? 1) < 0.35) continue;
    context.beginPath();
    context.arc(point.x * width, point.y * height, 5, 0, Math.PI * 2);
    context.fill();
  }
  // Counter the mirrored preview so anatomical hand labels remain readable.
  context.save();
  context.scale(-1, 1);
  const r = Math.max(13, width * 0.038);
  context.font = "bold " + Math.round(r * 1.25) + "px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const i of [15, 16]) {
    const hand = points[i];
    if (!hand || (hand.visibility ?? 1) < 0.35) continue;
    const x = -Math.max(r, Math.min(width - r, hand.x * width)),
      y = Math.max(r, Math.min(height - r, hand.y * height));
    context.fillStyle = i === 15 ? "#1260a7" : "#cc2415";
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "white";
    context.fillText(i === 15 ? "左" : "右", x, y);
  }
  context.restore();
}
