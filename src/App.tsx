import { Rush } from "./Rush";
import { useEffect, useRef, useState } from "react";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { lazy, Suspense } from "react";
import { Controls } from "./Controls";

import { MotionDetector, type Action, type Motion } from "./motion";
import type { PoseTracker } from "./pose";
import "./style.css";

const Arena = lazy(() => import("./Arena").then((m) => ({ default: m.Arena })));
type Credentials = { roomId: string; token: string };
type Game = {
  type: "state";
  mode: "pvp" | "cpu";
  you: number;
  hp: [number, number];
  stances: [Action, Action];
  ready: boolean;
  ended: boolean;
  winner: number;
  event: string;
};
export default function App() {
  const punch = useRef<() => void>(() => {});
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
  const [mode, setMode] = useState<"pvp" | "cpu">("pvp");
  const modeRef = useRef<"pvp" | "cpu">("pvp");
  const calibratedRef = useRef(false);
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const detector = useRef(new MotionDetector());
  const points = useRef<NormalizedLandmark[] | undefined>(undefined);
  const socket = useRef<WebSocket | null>(null);
  const lastStance = useRef<Action>("neutral");
  const attempt = useRef(0);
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

  function sendReady(ready: boolean) {
    if (
      modeRef.current === "cpu" &&
      socket.current?.readyState === WebSocket.OPEN
    ) {
      socket.current.send(JSON.stringify({ type: "ready", ready }));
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
    ws.onopen = () => {
      setNetworkStatus("接続済み");
      if (calibratedRef.current) sendReady(true);
    };
    ws.onmessage = (message) => {
      const next = JSON.parse(message.data) as Game;
      if (next.type === "state") {
        setGame(next);
        setMode(next.mode);
        modeRef.current = next.mode;
      }
    };
    ws.onerror = () =>
      setError("接続できません。Goサーバーを起動して再試行してください。");
    ws.onclose = () => setNetworkStatus("切断");
  }

  async function enterRoom(choice: "create" | "join" | "cpu") {
    setError("");
    try {
      const endpoint =
        choice === "cpu"
          ? "/api/cpu/rooms"
          : choice === "create"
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
      if (choice === "cpu") {
        url.searchParams.delete("room");
        url.searchParams.set("arena", "1");
      } else url.searchParams.set("room", credentials.roomId);
      history.replaceState(null, "", url);
      setGame(null);
      setMode(choice === "cpu" ? "cpu" : "pvp");
      modeRef.current = choice === "cpu" ? "cpu" : "pvp";
      connect(credentials);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "接続に失敗しました。");
    }
  }

  async function startCamera() {
    const id = ++attempt.current;
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("カメラには localhost または HTTPS が必要です。");
      return;
    }
    let tracker: PoseTracker | null = null;
    let stream: MediaStream | null = null;
    try {
      setCameraStatus("モデルを読み込み中");
      const { createPoseTracker, drawSkeleton } = await import("./pose");
      tracker = await createPoseTracker();
      if (id !== attempt.current) {
        tracker.close();
        return;
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
      if (id !== attempt.current || !video.current || !canvas.current) {
        tracker.close();
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const element = video.current;
      const runningTracker = tracker;
      const runningStream = stream;
      element.srcObject = stream;
      await element.play();
      if (id !== attempt.current) {
        tracker.close();
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      let frame = 0;
      let lastDetection = 0;
      let lastMotionUI = 0;
      const loop = (now: number) => {
        if (now - lastDetection >= 33 && element.readyState >= 2) {
          lastDetection = now;
          points.current = runningTracker.detect(element, now);
          drawSkeleton(canvas.current!, points.current);
          const result = detector.current.update(points.current, now);
          if (result.punch || now - lastMotionUI >= 100) {
            setMotion(result);
            lastMotionUI = now;
          }
          if (result.stance !== lastStance.current) {
            send(result.stance);
            lastStance.current = result.stance;
          }
          if (result.punch) {
            punch.current();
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
      if (id !== attempt.current) return;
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
      calibratedRef.current = true;
      sendReady(true);
      setError("");
    } else setError("肩と顔が見える位置で基準を設定してください。");
  }

  function stopCameraNow() {
    attempt.current++;
    setError("");
    sendReady(false);
    stopCamera.current?.();
    stopCamera.current = null;
    detector.current = new MotionDetector();
    points.current = undefined;
    lastStance.current = "neutral";
    send("neutral");
    setCalibrated(false);
    calibratedRef.current = false;
    setMotion({ stance: "neutral", punch: null, confidence: 0 });
    setCameraStatus("停止中");
  }

  const ownHP = game ? game.hp[game.you] : 100;
  const enemyHP =
    game && (game.ready || game.ended) ? game.hp[1 - game.you] : 100;
  const inviteURL =
    roomId && mode === "pvp"
      ? `${location.origin}/?room=${encodeURIComponent(roomId)}`
      : "";
  const matchMessage = game?.ended
    ? game.winner === game.you
      ? "YOU WIN"
      : "YOU LOSE"
    : game?.ready
      ? calibrated
        ? "FIGHT!"
        : "接続完了 · カメラを準備"
      : roomId
        ? mode === "cpu"
          ? "カメラを起動して基準を設定"
          : "対戦相手を待っています"
        : "カメラをつないでルームを作ろう";
  const arena = Boolean(
    roomId || new URLSearchParams(location.search).has("arena"),
  );
  return (
    <main className={arena ? "shell arena" : "lobby"}>
      <header className="mast">
        <a className="logo" href="/" aria-label="Cam Boxing ホーム">
          <i />
          CAM <em>BOXING</em>
        </a>
        {arena ? (
          <a href="/">← ラッシュに戻る</a>
        ) : (
          <details className="install">
            <summary>＋ アプリで遊ぶ</summary>
            <p>
              iPhone は Safari の共有、Android は Chrome
              のメニューで「ホーム画面に追加」を選択してください。X
              内では外部ブラウザで開いてください。
            </p>
          </details>
        )}
      </header>
      {!arena && (
        <Rush punch={punch} calibrated={calibrated} stop={stopCameraNow} />
      )}
      <div id="match">
        {arena && (
          <>
            <section className="game-panel">
              <div className="arena-topline">
                <span>
                  <i /> {game?.ready ? "LIVE ARENA" : "ARENA PREVIEW"}
                </span>
                <span>FIRST PERSON VIEW</span>
              </div>
              <div className="scoreboard">
                <div className="score-box">
                  <div className="score-label">
                    <span>01 / YOU</span>
                    <strong>
                      {ownHP}
                      <small>HP</small>
                    </strong>
                  </div>
                  <div className="meter">
                    <i style={{ width: `${ownHP}%` }} />
                  </div>
                </div>
                <b>VS</b>
                <div className="score-box">
                  <div className="score-label">
                    <span>02 / {mode === "cpu" ? "CPU" : "OPPONENT"}</span>
                    <strong>
                      {enemyHP}
                      <small>HP</small>
                    </strong>
                  </div>
                  <div className="meter enemy">
                    <i style={{ width: `${enemyHP}%` }} />
                  </div>
                </div>
              </div>
              <Suspense fallback={<p>リングを準備中…</p>}>
                <Arena
                  stance={game?.stances[1 - (game?.you ?? 0)] ?? "neutral"}
                  enemyHP={enemyHP}
                  event={game?.event ?? ""}
                />
              </Suspense>
              <div className="target-reticle" aria-hidden="true">
                <span />
              </div>
              <div className="arena-caption">
                <span className="caption-dash" />
                {matchMessage}
                <span className="caption-dash" />
              </div>
            </section>
          </>
        )}
        <Controls
          video={video}
          canvas={canvas}
          cameraStatus={cameraStatus}
          networkStatus={networkStatus}
          calibrated={calibrated}
          motion={motion}
          canJoin={Boolean(roomId && !game)}
          inviteURL={inviteURL}
          onStartCamera={() => void startCamera()}
          onStopCamera={stopCameraNow}
          onCalibrate={calibrate}
          onEnterRoom={(choice) => void enterRoom(choice)}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      {arena && (
        <footer>
          <span>CAM BOXING · 15 SEC RUSH</span>
          <span>
            周囲に十分なスペースを確保して遊んでください。認識と当たり判定は調整中です。
          </span>
        </footer>
      )}
    </main>
  );
}
