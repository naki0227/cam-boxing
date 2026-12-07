import { useEffect, useRef, useState } from "react";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { Arena } from "./Arena";
import { MotionDetector, type Action, type Motion } from "./motion";
import { createPoseTracker, drawSkeleton } from "./pose";
import "./style.css";

type Credentials = { roomId: string; token: string };
type Game = {
  type: "state";
  you: number;
  hp: [number, number];
  stances: [Action, Action];
  ready: boolean;
  ended: boolean;
  winner: number;
  event: string;
};
const labels: Record<Action, string> = {
  neutral: "構える",
  guard: "ガード",
  duck: "ダッキング",
  weave_left: "左ウィービング",
  weave_right: "右ウィービング",
  left_punch: "左パンチ",
  right_punch: "右パンチ",
};

export default function App() {
  const initialRoom = new URLSearchParams(location.search).get("room") ?? "";
  const [roomId, setRoomId] = useState(initialRoom);
  const [cameraStatus, setCameraStatus] = useState("停止中");
  const [networkStatus, setNetworkStatus] = useState("未接続");
  const [motion, setMotion] = useState<Motion>({
    stance: "neutral",
    punch: null,
    confidence: 0,
  });
  const [calibrated, setCalibrated] = useState(false);
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const detector = useRef(new MotionDetector());
  const points = useRef<NormalizedLandmark[] | undefined>(undefined);
  const socket = useRef<WebSocket | null>(null);
  const lastStance = useRef<Action>("neutral");
  const stopCamera = useRef<(() => void) | null>(null);

  useEffect(() => {
    const token =
      initialRoom && sessionStorage.getItem(`cam-boxing:${initialRoom}`);
    if (token) connect({ roomId: initialRoom, token });
    return () => {
      socket.current?.close();
      stopCamera.current?.();
    };
  }, []);

  function send(action: Action) {
    if (socket.current?.readyState === WebSocket.OPEN) {
      socket.current.send(JSON.stringify({ type: "input", action }));
    }
  }

  function connect(credentials: Credentials) {
    socket.current?.close();
    sessionStorage.setItem(
      `cam-boxing:${credentials.roomId}`,
      credentials.token,
    );
    const scheme = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(
      `${scheme}//${location.host}/api/rooms/${credentials.roomId}/ws?token=${encodeURIComponent(credentials.token)}`,
    );
    socket.current = ws;
    setRoomId(credentials.roomId);
    setNetworkStatus("接続中");
    ws.onopen = () => setNetworkStatus("接続済み");
    ws.onmessage = (message) => {
      const next = JSON.parse(message.data) as Game;
      if (next.type === "state") setGame(next);
    };
    ws.onerror = () =>
      setError("接続できません。Goサーバーを起動して再試行してください。");
    ws.onclose = () => setNetworkStatus("切断");
  }

  async function enterRoom(create: boolean) {
    setError("");
    try {
      const endpoint = create
        ? "/api/rooms"
        : `/api/rooms/${encodeURIComponent(roomId)}/join`;
      const response = await fetch(endpoint, { method: "POST" });
      if (!response.ok)
        throw new Error(
          response.status === 409
            ? "ルームは満員です。"
            : "ルームを開けませんでした。",
        );
      const credentials = (await response.json()) as Credentials;
      const url = new URL(location.href);
      url.searchParams.set("room", credentials.roomId);
      history.replaceState(null, "", url);
      connect(credentials);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "接続に失敗しました。");
    }
  }

  async function startCamera() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("カメラには localhost または HTTPS が必要です。");
      return;
    }
    let tracker: Awaited<ReturnType<typeof createPoseTracker>> | null = null;
    let stream: MediaStream | null = null;
    try {
      setCameraStatus("モデルを読み込み中");
      tracker = await createPoseTracker();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
      if (!video.current || !canvas.current) {
        tracker.close();
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const element = video.current;
      const runningTracker = tracker;
      const runningStream = stream;
      element.srcObject = stream;
      await element.play();
      let frame = 0;
      let lastDetection = 0;
      const loop = (now: number) => {
        if (now - lastDetection >= 33 && element.readyState >= 2) {
          lastDetection = now;
          points.current = runningTracker.detect(element, now);
          drawSkeleton(canvas.current!, points.current);
          const result = detector.current.update(points.current, now);
          setMotion(result);
          if (result.stance !== lastStance.current) {
            send(result.stance);
            lastStance.current = result.stance;
          }
          if (result.punch) {
            send(result.punch);
            window.setTimeout(() => send(lastStance.current), 300);
          }
          setCameraStatus(
            points.current ? "骨格を追跡中" : "身体を画面に入れてください",
          );
        }
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
      stopCamera.current = () => {
        cancelAnimationFrame(frame);
        runningTracker.close();
        runningStream.getTracks().forEach((track) => track.stop());
        element.srcObject = null;
      };
    } catch (cause) {
      tracker?.close();
      stream?.getTracks().forEach((track) => track.stop());
      setCameraStatus("停止中");
      setError(
        cause instanceof Error
          ? cause.message
          : "カメラを開始できませんでした。",
      );
    }
  }

  function calibrate() {
    if (points.current && detector.current.calibrate(points.current)) {
      setCalibrated(true);
      setError("");
    } else setError("肩と顔が見える位置で基準を設定してください。");
  }

  const ownHP = game ? game.hp[game.you] : 100;
  const enemyHP =
    game && (game.ready || game.ended) ? game.hp[1 - game.you] : 100;
  const inviteURL = roomId
    ? `${location.origin}/?room=${encodeURIComponent(roomId)}`
    : "";
  return (
    <main className="shell">
      <header>
        <div>
          <span className="eyebrow">CAM BOXING / PROTOTYPE 01</span>
          <h1>身体が、コントローラー。</h1>
        </div>
        <span className="privacy">● 映像は送信しません</span>
      </header>
      <section className="game-panel">
        <div className="scoreboard">
          <div>
            <span>YOU</span>
            <strong>{ownHP}</strong>
            <div className="meter">
              <i style={{ width: `${ownHP}%` }} />
            </div>
          </div>
          <b>VS</b>
          <div>
            <span>OPPONENT</span>
            <strong>{enemyHP}</strong>
            <div className="meter enemy">
              <i style={{ width: `${enemyHP}%` }} />
            </div>
          </div>
        </div>
        <Arena
          stance={game?.stances[1 - (game?.you ?? 0)] ?? "neutral"}
          enemyHP={enemyHP}
          event={game?.event ?? ""}
        />
        <div className="arena-caption">
          {game?.ended
            ? game.winner === game.you
              ? "YOU WIN"
              : "YOU LOSE"
            : game?.ready
              ? "FIGHT!"
              : "対戦相手を待っています"}
        </div>
      </section>
      <section className="controls">
        <div className="card camera-card">
          <div className="card-heading">
            <span>01 / CAMERA</span>
            <strong>{cameraStatus}</strong>
          </div>
          <div className="camera-frame">
            <video
              ref={video}
              playsInline
              muted
              aria-label="自分のカメラ映像"
            />
            <canvas ref={canvas} width={640} height={480} aria-hidden="true" />
          </div>
          <div className="button-row">
            <button
              onClick={() => void startCamera()}
              disabled={cameraStatus !== "停止中"}
            >
              カメラを起動
            </button>
            <button
              onClick={calibrate}
              className="secondary"
              disabled={cameraStatus !== "骨格を追跡中"}
            >
              構えて基準を設定
            </button>
          </div>
          <p className="hint">
            {calibrated
              ? "基準設定済み。両手と肩が見える距離で動いてください。"
              : "上半身を映して正面を向き、基準を設定してください。"}
          </p>
        </div>
        <div className="side-stack">
          <div className="card">
            <div className="card-heading">
              <span>02 / MATCH</span>
              <strong>{networkStatus}</strong>
            </div>
            <p>友達に招待URLを送って1対1で対戦。</p>
            <div className="button-row">
              <button onClick={() => void enterRoom(true)}>ルームを作る</button>
              {roomId && !game && (
                <button
                  className="secondary"
                  onClick={() => void enterRoom(false)}
                >
                  招待ルームに入る
                </button>
              )}
            </div>
            {inviteURL && (
              <div className="invite">
                <code>{inviteURL}</code>
                <button
                  className="secondary"
                  onClick={() => void navigator.clipboard.writeText(inviteURL)}
                >
                  コピー
                </button>
              </div>
            )}
          </div>
          <div className="card">
            <div className="card-heading">
              <span>03 / TRACKING</span>
              <strong>{calibrated ? "READY" : "STANDBY"}</strong>
            </div>
            <div className="readout">
              <span>検出動作</span>
              <strong>{labels[motion.punch ?? motion.stance]}</strong>
            </div>
            <div className="readout">
              <span>見えやすさ</span>
              <strong>{Math.round(motion.confidence * 100)}%</strong>
            </div>
            <p className="hint">
              顔の前に両手を置くとガード。頭を下げるとダック。左右に寄せるとウィーブ。拳を前に伸ばすとパンチ。
            </p>
          </div>
        </div>
      </section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <footer>
        試作版 • 認識と当たり判定は調整中 •
        周囲に十分なスペースを確保してください
      </footer>
    </main>
  );
}
