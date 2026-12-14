import { useGold } from "./Gold";
import { Scoreboard } from "./Scoreboard";
import { Roster, useRoster } from "./Roster";
import { fighters, type Fighter } from "./fighters";
import { FightPad } from "./FightPad";
import { isPunch } from "./input";
import { useSound } from "./useSound";
import { finisher } from "./motion";
import { League, Command, Replay, type Clip } from "./Showtime";
import { Rush } from "./Rush";
import { useEffect, useRef, useState } from "react";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { lazy, Suspense } from "react";
import { Controls } from "./Controls";

import {
  Hold,
  gesture,
  moves,
  validPose,
  canTrack,
  trackingHint,
  inCameraUnits,
  cameraHands,
  MotionDetector,
  type Action,
  type Motion,
} from "./motion";
import type { PoseTracker } from "./pose";
import "./style.css";
import "./battle.css";

const Arena = lazy(() => import("./Arena").then((m) => ({ default: m.Arena })));
type Credentials = { roomId: string; token: string };
export type Strike = {
  seq: number;
  move: Action;
  hit: boolean;
  damage: number;
  special: boolean;
  counter: boolean;
  combo: number;
  jabs: number;
};
type Game = {
  round: number;
  fighters?: [Fighter, Fighter];
  seconds: number;
  ranked: boolean;
  reason: string;
  stamina: [number, number];
  strikes: [Strike, Strike];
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
  const roster = useRoster();
  const gold = useGold();
  const [manual, setManual] = useState(true);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState("");
  const ring = useRef<HTMLElement>(null);
  const manualRef = useRef(true);
  const [progress, setProgress] = useState(0);
  const hold = useRef(new Hold());
  const [paused, setPaused] = useState(false);
  const [clip, setClip] = useState<Clip>([]);
  const mixer = useSound();
  const { audio, scene, sound, toggle } = mixer;

  const [handsFree, setHandsFree] = useState(false);
  const [rushWait, setRushWait] = useState<"start" | "again" | null>(null);
  const rushStart = useRef<() => void>(() => {});
  const observe = useRef<(now: number) => void>(() => {});
  const punch = useRef<(move: Action) => void>(() => {});
  const initialRoom = new URLSearchParams(location.search).get("room") ?? "";
  const [roomId, setRoomId] = useState(initialRoom);
  const [canCalibrate, setCanCalibrate] = useState(false);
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
  const [reversed, setReversed] = useState(() => {
    try {
      return localStorage.getItem("boxing:reverseHands") === "1";
    } catch {
      return false;
    }
  });
  const reversedRef = useRef(reversed);
  function reverseHands() {
    const next = !reversedRef.current;
    reversedRef.current = next;
    setReversed(next);
    detector.current.resetHands();
    try {
      localStorage.setItem("boxing:reverseHands", next ? "1" : "0");
    } catch {
      /* session only */
    }
  }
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

  function pauseCPU() {
    if (modeRef.current !== "cpu" || !calibratedRef.current) return;
    sendReady(false);
    calibratedRef.current = false;
    setCalibrated(false);
    detector.current = new MotionDetector();
    lastStance.current = "neutral";
    setPaused(true);
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) {
        if (manualRef.current && modeRef.current === "cpu") {
          sendReady(false);
          setPaused(true);
        } else pauseCPU();
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  function send(action: Action) {
    if (socket.current?.readyState === WebSocket.OPEN) {
      socket.current.send(JSON.stringify({ type: "input", action }));
    }
  }

  const waitingForRing = useRef(false);
  const [drawn, setDrawn] = useState("");
  function sendReady(ready: boolean) {
    if (ready && waitingForRing.current) return;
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
    waitingForRing.current = modeRef.current === "cpu";
    setDrawn("");
    socket.current = ws;
    setRoomId(credentials.roomId);
    setNetworkStatus("接続中");
    ws.onopen = () => {
      if (socket.current !== ws) return;
      setNetworkStatus("接続済み");
      if ((manualRef.current && !document.hidden) || calibratedRef.current) {
        sendReady(true);
        send(lastStance.current);
      }
    };
    ws.onmessage = (message) => {
      if (socket.current !== ws) return;
      const next = JSON.parse(message.data) as Game;
      if (next.type === "state") {
        if (next.ended)
          roster.result(
            credentials.roomId,
            next.reason,
            next.winner === next.you,
          );
        setGame(next);
        setMode(next.mode);
        modeRef.current = next.mode;
      }
    };
    ws.onerror = () =>
      setError(
        "対戦に接続できません。通信状態を確認してもう一度お試しください。",
      );
    ws.onclose = () => {
      if (socket.current === ws) setNetworkStatus("切断");
    };
  }

  async function enterRoom(choice: "create" | "join" | "cpu" | "ranked") {
    if (pending) return;
    setPending(true);
    setCopied("");
    setError("");
    try {
      const endpoint =
        choice === "ranked"
          ? "/api/league"
          : choice === "cpu"
            ? "/api/cpu/rooms"
            : choice === "create"
              ? "/api/rooms"
              : `/api/rooms/${encodeURIComponent(roomId)}/join`;
      const response = await fetch(endpoint + "?fighter=" + roster.selected, {
        method: "POST",
      });
      if (!response.ok)
        throw new Error(
          response.status === 409
            ? choice === "ranked"
              ? "数秒後にもう一度お試しください"
              : "ルームは満員です。"
            : "ルームを開けませんでした。",
        );
      const credentials = (await response.json()) as Credentials;
      const url = new URL(location.href);
      if (choice === "cpu" || choice === "ranked") {
        url.searchParams.delete("room");
        url.searchParams.set("arena", "1");
      } else url.searchParams.set("room", credentials.roomId);
      history.replaceState(null, "", url);
      setPaused(false);
      if (manual) {
        lastStance.current = "neutral";
        setMotion({ stance: "neutral", punch: null, confidence: 0 });
      }
      window.scrollTo(0, 0);
      setClip([]);
      roster.reset();
      setGame(null);
      setMode(choice === "cpu" ? "cpu" : "pvp");
      modeRef.current = choice === "cpu" ? "cpu" : "pvp";
      connect(credentials);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "接続に失敗しました。");
    } finally {
      setPending(false);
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
      let lastVideoTime = -1;
      let lastMotionUI = 0;
      let lostSince = 0;
      let stableSince = 0;
      let lastCenter = 0;
      let lastWidth = 0;
      let showMoveUntil = 0;
      const loop = (now: number) => {
        if (
          now - lastDetection >= 32 &&
          element.readyState >= 2 &&
          element.currentTime !== lastVideoTime
        ) {
          lastVideoTime = element.currentTime;
          lastDetection = now;
          const raw = cameraHands(
            runningTracker.detect(element, now),
            reversedRef.current,
          );
          const overlay = canvas.current!;
          if (
            overlay.width !== element.videoWidth ||
            overlay.height !== element.videoHeight
          ) {
            overlay.width = element.videoWidth;
            overlay.height = element.videoHeight;
          }
          drawSkeleton(overlay, raw);
          points.current = inCameraUnits(
            raw,
            element.videoWidth,
            element.videoHeight,
          );
          const body = points.current;
          const ready =
            validPose(body) && Math.abs(body[11].x - body[12].x) >= 0.075;
          setCanCalibrate(ready);
          if (ready) {
            const center = (body[11].x + body[12].x) / 2;
            const width = Math.abs(body[11].x - body[12].x);
            if (
              !stableSince ||
              Math.abs(center - lastCenter) > width * 0.15 ||
              Math.abs(width - lastWidth) > width * 0.18
            ) {
              stableSince = now;
              lastCenter = center;
              lastWidth = width;
            }
            if (
              !calibratedRef.current &&
              !socket.current &&
              !document.hidden &&
              now - stableSince >= 400
            )
              calibrate();
          } else stableSince = 0;
          if (canTrack(points.current, calibratedRef.current)) lostSince = 0;
          else if (!lostSince) lostSince = now;
          else if (now - lostSince > 850) pauseCPU();
          observe.current(now);
          const result = detector.current.update(
            points.current,
            now,
            reversedRef.current,
          );
          if (result.punch) showMoveUntil = now + 330;
          if (
            result.punch ||
            (now >= showMoveUntil && now - lastMotionUI >= 100)
          ) {
            setMotion(result);
            lastMotionUI = now;
          }
          if (result.stance !== lastStance.current) {
            send(result.stance);
            lastStance.current = result.stance;
          }
          if (result.punch) {
            punch.current(result.punch);
            send(result.punch);
            window.setTimeout(() => send(lastStance.current), 300);
          }
          setCameraStatus(trackingHint(points.current, calibratedRef.current));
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
      setPaused(false);
      setCalibrated(true);
      calibratedRef.current = true;
      sendReady(true);
      setError("");
    } else setError("肩と顔が見える位置で基準を設定してください。");
  }

  function stopCameraNow() {
    setPaused(false);
    setHandsFree(false);
    setProgress(0);
    hold.current = new Hold();
    attempt.current++;
    setError("");
    sendReady(false);
    stopCamera.current?.();
    stopCamera.current = null;
    detector.current = new MotionDetector();
    points.current = undefined;
    setCanCalibrate(false);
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
    roomId && mode === "pvp" && game && !game.ranked
      ? `${location.origin}/?room=${encodeURIComponent(roomId)}`
      : "";
  const matchMessage =
    manual && !game?.ended
      ? !roomId
        ? "カメラなしですぐ対戦"
        : paused
          ? "一時停止中"
          : !game?.ready
            ? game
              ? mode === "cpu"
                ? "選手が入場中です"
                : "対戦相手を待っています"
              : "ルームに参加しよう"
            : moves[motion.punch ?? motion.stance]
      : game?.ended
        ? game.winner === -1
          ? "DRAW"
          : game.winner === game.you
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
  const rematch = Boolean(game?.ended && mode === "cpu");
  const waiting = arena
    ? manual
      ? null
      : rematch
        ? "again"
        : (!calibrated && roomId) || (handsFree && !roomId && !pending)
          ? "start"
          : null
    : rushWait;
  useEffect(() => {
    observe.current = (now) => {
      const value = hold.current.update(
        Boolean(waiting) && gesture(points.current, waiting === "again"),
        now,
      );
      setProgress(Math.round(value * 100));
      if (value !== 1) return;
      if (!calibratedRef.current) calibrate();
      if (!calibratedRef.current) return;
      if (!arena) rushStart.current();
      else if (rematch || (!roomId && handsFree)) {
        void enterRoom("cpu");
        window.scrollTo(0, 0);
      } else window.scrollTo(0, 0);
    };
  });
  const finishTitle =
    game?.reason === "KO"
      ? "K.O."
      : game?.reason === "FORFEIT"
        ? "不戦勝"
        : "判定";
  const player = game?.fighters?.[game.you] || roster.selected;
  const rival = game ? game.fighters?.[1 - game.you] || "ren" : roster.preview;
  const ringKey = roomId + "/" + rival;
  useEffect(() => {
    if (!game || !waitingForRing.current || drawn !== ringKey) return;
    waitingForRing.current = false;
    if (
      !paused &&
      !document.hidden &&
      (manualRef.current || calibratedRef.current)
    ) {
      sendReady(true);
      send(lastStance.current);
    }
  }, [game, drawn, ringKey, paused]);
  const ownStrike = game?.strikes?.[game.you];
  const enemyStrike = game?.strikes?.[1 - game.you];
  const previousAttacks = useRef([0, 0]);
  useEffect(() => {
    if (arena)
      scene.current = game?.ended
        ? "result"
        : game?.ready
          ? game.seconds <= 5
            ? "final"
            : "fight"
          : "menu";
  }, [game?.ready, game?.seconds, game?.ended, arena, scene]);
  useEffect(() => {
    if (sound && game?.ready && !game.ended) audio.current?.bell();
  }, [game?.round, game?.ready]);
  useEffect(() => {
    const [a, b] = previousAttacks.current;
    previousAttacks.current = [ownStrike?.seq ?? 0, enemyStrike?.seq ?? 0];
    if (!sound) return;
    const score = audio.current;
    if (!score) return;
    if (ownStrike?.seq && ownStrike.seq !== a) score.punch(ownStrike);
    if (enemyStrike?.seq && enemyStrike.seq !== b) score.punch(enemyStrike);
    if (game?.ended)
      score.finish(game.winner === game.you, score.ctx.currentTime + 0.29);
  }, [ownStrike?.seq, enemyStrike?.seq, game?.ended]);
  useEffect(() => {
    if (!sound || !audio.current) return;
    const line = game?.ended
      ? game.winner === -1
        ? "引き分け！"
        : game.winner === game.you
          ? "勝利！"
          : "試合終了！"
      : ownStrike?.special
        ? finisher(ownStrike.move) + "！"
        : ownStrike?.counter
          ? "カウンター！"
          : ownStrike?.combo === 3
            ? "スリーコンボ！"
            : "";
    if (!line) return;
    if (!game?.ended) audio.current.crowd();
    if ("speechSynthesis" in window) {
      const voice = new SpeechSynthesisUtterance(line);
      voice.lang = "ja-JP";
      voice.rate = 1.12;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(voice);
    }
  }, [ownStrike?.seq, game?.ended]);
  const inPlay = Boolean(
    game?.ready && !game.ended && networkStatus === "接続済み",
  );
  function input(action: Action) {
    if (!manualRef.current) return;
    if (!isPunch(action)) {
      lastStance.current = action;
      setMotion({ stance: action, punch: null, confidence: 1 });
    }
    send(action);
  }
  function choose(buttons: boolean) {
    if (buttons === manual) return;
    stopCameraNow();
    manualRef.current = buttons;
    setManual(buttons);
  }
  const fighting =
    manual &&
    (inPlay ||
      (!!game &&
        !game.ended &&
        mode === "cpu" &&
        networkStatus === "接続済み"));
  const active = cameraStatus !== "停止中";
  return (
    <main
      className={
        arena ? "shell ringside" + (fighting ? " battling" : "") : "lobby"
      }
    >
      {mixer.failed && (
        <p role="alert">このブラウザでは音声を開始できませんでした。</p>
      )}
      <header className="mast">
        <a className="logo" href="/" aria-label="Cam Boxing ホーム">
          <i />
          CAM <em>BOXING</em>
        </a>
        {arena && game?.ranked && <b className="rankedLabel">RANKED</b>}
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
        <Rush
          gold={gold.active}
          shop={gold.button}
          tracking={cameraStatus}
          mixer={mixer}
          progress={progress}
          setWait={setRushWait}
          launch={rushStart}
          punch={punch}
          calibrated={calibrated}
          stop={stopCameraNow}
        />
      )}
      <div id="match">
        {arena && (
          <>
            {(!game || game.ended) && (
              <div className="method" aria-label="操作方法">
                <button
                  disabled={pending}
                  aria-pressed={manual}
                  onClick={() => choose(true)}
                >
                  カメラなし
                </button>
                <button
                  disabled={pending}
                  aria-pressed={!manual}
                  onClick={() => choose(false)}
                >
                  カメラ操作
                </button>
              </div>
            )}
            {(!game || game.ended) && (
              <Roster
                roster={roster}
                disabled={pending || networkStatus === "接続中"}
              />
            )}
            <div className="bout">
              <section
                ref={ring}
                className={
                  "game-panel" + (manual && inPlay ? " interactive" : "")
                }
              >
                <div className="arena-topline">
                  <span>
                    <i /> {game?.ready ? "LIVE ARENA" : "ARENA PREVIEW"}
                  </span>
                  <span>
                    {game?.ranked ? "RANKED" : "ROUND"} {game?.round ?? 1} / 3
                  </span>
                </div>
                {!game ? (
                  <div className="fighterTitle">
                    <strong>{rival.toUpperCase()}</strong>
                    {fighters[rival].title}
                  </div>
                ) : (
                  <Scoreboard
                    round={game.round}
                    seconds={game.seconds}
                    own={{
                      id: player,
                      label: "1P",
                      hp: ownHP,
                      energy: game.stamina[game.you],
                    }}
                    enemy={{
                      id: rival,
                      label: mode === "cpu" ? "CPU" : "2P",
                      hp: enemyHP,
                      energy: game.stamina[1 - game.you],
                    }}
                  />
                )}
                <Suspense fallback={<p>リングを準備中…</p>}>
                  <Arena
                    gold={gold.active}
                    stance={game?.stances[1 - (game?.you ?? 0)] ?? "neutral"}
                    enemyHP={enemyHP}
                    preview={!game}
                    player={player}
                    rival={rival}
                    onDraw={() => setDrawn(ringKey)}
                    key={roomId}
                    own={motion.stance}
                    strike={ownStrike}
                    incoming={enemyStrike}
                    live={Boolean(game?.ready)}
                    ended={Boolean(game?.ended)}
                    onClip={setClip}
                  />
                </Suspense>
                {game?.ready && !game.ended && <Command strike={ownStrike} />}
                {ownStrike?.seq ? (
                  <div
                    key={roomId + ownStrike.seq}
                    className={
                      "impact " +
                      (ownStrike.special ? "super " : "") +
                      (ownStrike.hit ? "land" : "miss")
                    }
                  >
                    <strong>
                      {ownStrike.special
                        ? finisher(ownStrike.move)
                        : moves[ownStrike.move]}
                    </strong>
                    {ownStrike.counter && <small> COUNTER</small>}
                    <b>
                      {ownStrike.hit
                        ? (ownStrike.combo > 1
                            ? ownStrike.combo + " COMBO"
                            : "HIT") +
                          " −" +
                          ownStrike.damage
                        : "BLOCK / MISS"}
                    </b>
                  </div>
                ) : null}
                {enemyStrike?.seq ? (
                  <div
                    key={"enemy" + roomId + enemyStrike.seq}
                    className={enemyStrike.hit ? "damage" : "evade"}
                  >
                    {enemyStrike.special && (
                      <small>{finisher(enemyStrike.move)} </small>
                    )}
                    {enemyStrike.hit
                      ? "−" + enemyStrike.damage + " HP"
                      : "DEFENSE"}
                  </div>
                ) : null}
                {game?.ended && (
                  <div className="finish">
                    <strong>{finishTitle}</strong>
                    {matchMessage}
                  </div>
                )}
                {waiting && active && (
                  <div className="holdbar" style={{ width: progress + "%" }} />
                )}
                <div className="arena-caption">
                  <span className="caption-dash" />
                  {waiting && active
                    ? rematch
                      ? "両手を頭より上に1.2秒で再戦"
                      : paused
                        ? "一時停止 · 片手を顔の横に1.2秒で再開"
                        : "顔の横に片手を1.2秒キープ"
                    : game?.ready && !game.ended && calibrated
                      ? moves[motion.punch ?? motion.stance]
                      : matchMessage}
                  <span className="caption-dash" />
                </div>
              </section>
              {manual && inPlay && !paused && (
                <FightPad ring={ring} input={input} stance={motion.stance} />
              )}
              {fighting && mode === "cpu" && (
                <button
                  className="pause secondary"
                  data-paused={paused}
                  aria-label={paused ? "再開" : "一時停止"}
                  onClick={() => {
                    setPaused(!paused);
                    sendReady(paused);
                  }}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    width="21"
                    height="21"
                    fill="currentColor"
                  >
                    <path
                      d={
                        paused
                          ? "M5 2L22 12 5 22Z"
                          : "M5 3h5v18H5zM14 3h5v18h-5z"
                      }
                    />
                  </svg>
                  {paused ? "再開" : "一時停止"}
                </button>
              )}
            </div>
            {manual && !fighting && (
              <div className="entry">
                {networkStatus === "切断" && roomId && !game?.ended ? (
                  <a href="/?arena=1">切断されました · 対戦選択へ戻る</a>
                ) : roomId && !game ? (
                  <button
                    disabled={pending || networkStatus === "接続中"}
                    onClick={() => void enterRoom("join")}
                  >
                    招待ルームに入る
                  </button>
                ) : !roomId || game?.ended ? (
                  <>
                    <button
                      disabled={pending}
                      onClick={() => void enterRoom("cpu")}
                    >
                      {rematch ? "CPUと再戦" : "CPUと対戦"}
                    </button>
                    <button
                      disabled={pending}
                      className="secondary"
                      onClick={() => void enterRoom("create")}
                    >
                      友達を招待
                    </button>
                  </>
                ) : inviteURL && !game?.ready ? (
                  <>
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(inviteURL);
                          setCopied("コピーしました");
                        } catch {
                          setCopied(inviteURL);
                        }
                      }}
                    >
                      招待リンクをコピー
                    </button>
                    <a href="/?arena=1">戻る</a>
                  </>
                ) : null}
                {copied && !game?.ready && <span role="status">{copied}</span>}
              </div>
            )}
            {game?.ended && clip.length > 0 && (
              <Replay
                audio={audio}
                enabled={sound}
                frames={clip}
                title={finishTitle + " · " + matchMessage}
              />
            )}
            <div className="corner">
              {(!game || game.ended) && gold.button}
              {!manual && !roomId && !active && (
                <button
                  onClick={() => {
                    setHandsFree(true);
                    void startCamera();
                  }}
                >
                  ハンズフリーでCPU戦を始める
                </button>
              )}
              {active && (
                <b>
                  {cameraStatus} ·{" "}
                  {waiting
                    ? progress + "%"
                    : moves[motion.punch ?? motion.stance]}
                </b>
              )}
              <button
                className="secondary"
                aria-pressed={sound}
                data-sound
                onClick={toggle}
              >
                BGM・実況・効果音 {sound ? "ON" : "OFF"}
              </button>
              {manual ? (
                <span>タッチ・マウス・キーボード・ゲームパッド対応</span>
              ) : (
                <span>
                  肩ごと左右に移動 → ステップ ／ 頭だけ傾ける → ウィーブ
                </span>
              )}
            </div>
            <League
              ranked={!!game?.ranked}
              ended={!!game?.ended}
              ready={
                !pending && (manual || calibrated) && (!roomId || !!game?.ended)
              }
              join={() => void enterRoom("ranked")}
            />
            {game?.ranked && !game.ready && !game.ended && (
              <a href="/?arena=1">マッチングを中止</a>
            )}
            <details className="manual">
              <summary>操作ガイド · 必殺技とカウンター</summary>
              <p>
                ジャブを2発。各間隔0.72秒以内に、右を前に出すと閃光ストレート、横からなら旋風フック、下からなら紅蓮アッパー。通常10、必殺26ダメージ。相手の空振りから0.35秒以内に当てるとさらに4ダメージ。
              </p>
              <p>
                黄色のスタミナは1発で12消費し、毎秒16回復。足りないときは少し休もう。30秒×3ラウンド終了時は残りHPで判定。
              </p>
              {manual ? (
                <>
                  <p>
                    リングの左側をタップでジャブ、右側でストレート。横に払うとフック、上に払うとアッパー。動かし始めた側の手で打ちます。長押しでガード、下に払うとダック。マウスは左・右クリックとドラッグで操作。
                  </p>
                  <p>
                    キーボード ／ J・K でジャブ・ストレート、U・I
                    で左右フック、N・M で左右アッパー。A・D で移動、Q・E
                    でウィーブ、S でダック、スペースでガード。
                  </p>
                  <p>
                    標準ゲームパッド ／
                    ボタンを押して接続。左・下のボタンでジャブ・ストレート、上・右で左右フック、L1・R1
                    で左右アッパー、トリガーでガード。左スティックか十字キーの左右で移動、下でダック。
                  </p>
                </>
              ) : (
                <p>
                  両拳を顔の横に置いてガード。肘は画面外でもOK。片方の拳を少し内側へ突き出すと左はジャブ、右はストレート。横から内側に振るとフック、下から鼻の高さまで拳を突き上げるとアッパー。打つたびに構えに戻します。
                </p>
              )}
              <p>
                フックにはダック、アッパーには横移動。
                {!manual &&
                  "両手を顔の横に戻すとガード。周囲を空けて動いてください。"}
              </p>
            </details>
          </>
        )}
        {(!arena || !manual) && (
          <Controls
            video={video}
            canvas={canvas}
            cameraStatus={cameraStatus}
            reversed={reversed}
            onReverse={reverseHands}
            canCalibrate={canCalibrate}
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
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      {arena && (
        <footer>
          <a
            href="https://enludus.com/products/cam-boxing"
            target="_blank"
            rel="noreferrer"
          >
            利用規約・プライバシー・特商法表記
          </a>
          <span>
            周囲に十分なスペースを確保して遊んでください。認識と当たり判定は調整中です。
          </span>
        </footer>
      )}
      {gold.panel}
    </main>
  );
}
