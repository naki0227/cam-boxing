import { gamepadState, isPunch, keys } from "./input";
import type { useSound } from "./useSound";
import { finisher } from "./motion";
import { moves, type Action } from "./motion";
import { saveResult } from "./resultCard";
import { useState, useEffect, useRef, type RefObject } from "react";

type Mode = "tap" | "cam";
const params = new URLSearchParams(location.search);
const invited = params.get("rush") === "cam" ? "cam" : "tap";
const target = /^\d{1,3}$/.test(params.get("beat") ?? "")
  ? Number(params.get("beat"))
  : null;
const support = import.meta.env.VITE_SUPPORT_URL as string | undefined;
function best(mode: Mode) {
  try {
    return Number(localStorage.getItem("rush:" + mode)) || 0;
  } catch {
    return 0;
  }
}

type Phase = "idle" | "setup" | "play" | "done";
function Icon({ camera = false }: { camera?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="21"
      height="21"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {camera ? (
        <>
          <rect x="2" y="6" width="13" height="12" rx="2" />
          <path d="M15 10l7-4v12l-7-4Z" />
        </>
      ) : (
        <path d="M9 12V5a2 2 0 0 1 4 0v6l6 2q2 1 1 4l-1 5H9l-6-8q0-3 3-2l3 3ZM5 8a6 6 0 1 1 12 0" />
      )}
    </svg>
  );
}
export function Rush({
  gold,
  tracking,
  shop,
  mixer,
  punch,
  progress,
  launch,
  setWait,
  calibrated,
  stop,
}: {
  gold: boolean;
  tracking: string;
  shop: React.ReactNode;
  mixer: ReturnType<typeof useSound>;
  punch: RefObject<(move: Action) => void>;
  progress: number;
  launch: RefObject<() => void>;
  setWait: (v: "start" | "again" | null) => void;
  calibrated: boolean;
  stop: () => void;
}) {
  const [charged, setCharged] = useState(false);
  const [last, setLast] = useState<Action | null>(null);
  const [mode, setMode] = useState<Mode>(invited);
  const [phase, setPhase] = useState<Phase>("idle");
  const [count, setCount] = useState(0);
  const [record, setRecord] = useState(false);
  const [left, setLeft] = useState(15);
  const [copy, setCopy] = useState("");
  const { audio, sound, scene, toggle } = mixer;
  const muted = useRef(!sound);
  useEffect(() => {
    muted.current = !sound;
  }, [sound]);
  useEffect(() => {
    scene.current =
      phase === "done"
        ? "result"
        : phase === "play" && left <= 15
          ? left <= 5
            ? "final"
            : "fight"
          : "menu";
  }, [scene, phase, left]);
  const end = useRef(0);
  const score = useRef(0);
  const cam = mode === "cam";
  const goal = mode === invited ? target : null;
  const label = cam ? "カメラ" : "タップ";
  const url = location.origin + "/?rush=" + mode + "&beat=" + count;
  const tweet = new URLSearchParams({
    text:
      "🥊 15秒で" +
      count +
      "発！" +
      label +
      "でこの記録を超えられる？ #CamBoxing #15秒ラッシュ",
    url,
  });
  function hit(move: Action = "left_punch", special = false) {
    const now = performance.now();
    if (now >= end.current - 15000 && now < end.current) {
      setCount(++score.current);
      if (!muted.current)
        audio.current?.punch({ move, hit: true, special }, undefined, true);
    }
  }
  useEffect(() => {
    if (phase !== "play") return;
    let jabs = 0,
      previous = -Infinity;
    if (cam)
      punch.current = (move) => {
        const now = performance.now();
        if (now < end.current - 15000 || now >= end.current) return;
        if (now - previous > 720) jabs = 0;
        previous = now;
        const special = move !== "left_punch" && jabs === 2;
        jabs = move === "left_punch" ? Math.min(jabs + 1, 2) : 0;
        setCharged(special);

        setLast(move);
        hit(move, special);
      };
    let buttons = new Map<string, Action>();
    const key = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.metaKey || event.ctrlKey)
        return;
      const move = keys[event.code];
      if (move && isPunch(move)) {
        event.preventDefault();
        hit(move);
      }
    };
    if (!cam) window.addEventListener("keydown", key);
    let last = 19;
    const timer = setInterval(() => {
      if (!cam && !document.hidden) {
        const current = gamepadState();
        for (const [id, action] of current)
          if (!buttons.has(id) && isPunch(action)) hit(action);
        buttons = current;
      }
      const ms = end.current - performance.now();
      const seconds = Math.ceil(ms / 1000);
      if (seconds !== last && !muted.current) {
        if (seconds === 15) audio.current?.bell();
        else if (seconds > 15 || (seconds > 0 && seconds <= 3))
          audio.current?.cue(650);
        else if (seconds <= 0)
          audio.current?.finish(score.current > best(mode));
      }
      last = seconds;
      setLeft(Math.max(0, Math.ceil(ms / 100) / 10));
      if (ms <= 0) {
        clearInterval(timer);
        const previous = best(mode);
        setRecord(score.current > previous);
        try {
          localStorage.setItem(
            "rush:" + mode,
            String(Math.max(previous, score.current)),
          );
        } catch {
          /* Storage unavailable */
        }
        setPhase("done");
      }
    }, 40);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", key);
      punch.current = () => {};
    };
  }, [mode, phase, punch, cam]);
  useEffect(() => {
    setWait(
      cam && phase === "setup"
        ? "start"
        : cam && phase === "done" && calibrated
          ? "again"
          : null,
    );
    launch.current = begin;
  }, [phase, calibrated, cam, launch, setWait]);
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });
  useEffect(() => {
    if (!cam || phase !== "done") return;
    const timeout = setTimeout(() => stopRef.current(), 30000);
    return () => clearTimeout(timeout);
  }, [cam, phase]);
  function start() {
    if (cam && !calibrated) {
      setPhase("setup");
      return;
    }
    begin();
  }
  function begin() {
    setLast(null);
    score.current = 0;
    setCount(0);
    setCopy("");
    end.current = performance.now() + 18000;
    setLeft(18);
    setPhase("play");
    window.scrollTo(0, 0);
  }
  function back() {
    end.current = 0;
    if (cam) stop();
    setPhase("idle");
    setCount(0);
    setCopy("");
  }
  const supportLink = support &&
    /^https:\/\/buy\.stripe\.com\//.test(support) && (
      <a href={support} rel="noreferrer" target="_blank">
        開発を応援する ↗
      </a>
    );
  return (
    <section className={"rush " + phase}>
      <button
        className="audio"
        data-sound
        aria-label="BGM・効果音"
        aria-pressed={sound}
        onClick={toggle}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          stroke="currentColor"
          strokeWidth="1.7"
          fill="none"
          aria-hidden="true"
        >
          <path d="M2 8h3l5-4v12l-5-4H2Z" />
          <path
            d={sound ? "M13 7q3 3 0 6M16 4q5 6 0 12" : "M13 8l5 5m0-5-5 5"}
          />
        </svg>
        {sound ? "ON" : "OFF"}
      </button>
      {phase === "idle" && (
        <>
          <div className="hero">
            <div className="kicker">TIME ATTACK</div>
            <h1>
              15 SEC
              <br />
              <em>RUSH</em>
            </h1>
            <h2>
              {goal === null
                ? "15秒で、何発打てる？"
                : goal + "発の記録を超えられる？"}
            </h2>
            <div className="pick">
              {(["tap", "cam"] as const).map((m) => (
                <button
                  key={m}
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                >
                  <Icon camera={m === "cam"} />
                  {m === "tap" ? "タップ" : "カメラ"}
                </button>
              ))}
            </div>
            <p>
              {cam
                ? "上半身を映してパンチ。映像は端末内だけ。"
                : "合図が出たら、画面の的をひたすら連打！"}
            </p>
            <button className="go" onClick={start}>
              {cam ? "カメラを準備" : "スタート"}
              <span>❯❯</span>
            </button>
            <div className="best">
              自己ベスト <b>{best(mode)}</b> HITS
            </div>
          </div>
          <nav>
            <a href="/?arena=1">
              <b>VS</b> 対戦する（カメラ不要） <span>→</span>
            </a>
            {shop ?? supportLink}
          </nav>
        </>
      )}
      {phase === "setup" && (
        <div className="prepare">
          <button className="exit" onClick={back}>
            ← 戻る
          </button>
          <h2>カメラの準備</h2>
          <p>
            周囲を空けてカメラを起動。顔の横で片手を1.2秒キープして開始。{" "}
            {progress}%
          </p>
          {calibrated && (
            <button className="go" onClick={start}>
              スタート ❯
            </button>
          )}
        </div>
      )}
      {phase === "play" && (
        <div className="fight">
          <button className="exit" onClick={back}>
            × 中断
          </button>
          {cam && last && (
            <div className="rushMove" key={count}>
              {charged ? finisher(last) : moves[last]}
            </div>
          )}
          <div className="kicker">{label} / 15 SEC RUSH</div>
          <div className={left <= 3 ? "time urgent" : "time"}>
            {Math.min(15, left).toFixed(1)} <small>SEC</small>
          </div>
          <button
            className={cam && last && charged ? "pad charged" : "pad"}
            aria-label="パンチ"
            disabled={cam || left > 15}
            style={{
              background:
                "conic-gradient(#ff3927 " +
                Math.min(left / 15, 1) * 360 +
                "deg,#ffffff26 0deg)",
            }}
            onClick={() => hit()}
          >
            <strong key={left > 15 ? Math.ceil(left) : count}>
              {left > 15 ? Math.ceil(left - 15) : count}
            </strong>
            {left > 15 ? "READY" : "HITS"}
          </button>
          <h2>{left > 15 ? "構えて！" : cam ? tracking : "的を連打！"}</h2>
          <p>
            {goal === null
              ? "自己ベスト " + best(mode) + " 発"
              : count > goal
                ? "挑戦成功！"
                : "あと " + (goal - count + 1) + " 発で勝利"}
          </p>
        </div>
      )}
      {phase === "done" && (
        <div className="hero result">
          <div className="kicker">
            {record ? "NEW BEST" : "TIME UP"} / {label}
          </div>
          <h1>
            {count} <em>HITS</em>
          </h1>
          <h2>
            {goal === null
              ? record
                ? "自己ベスト更新！"
                : "ラッシュ終了！"
              : count > goal
                ? "挑戦成功！"
                : count === goal
                  ? "引き分け！"
                  : "あと" + (goal - count + 1) + "発で勝利！"}
          </h2>
          <p>15秒ラッシュ / 自己ベスト {best(mode)} 発</p>
          <a
            className="go share"
            target="_blank"
            rel="noreferrer"
            href={"https://twitter.com/intent/tweet?" + tweet}
          >
            𝕏 で挑戦状を送る ↗
          </a>
          <div className="pick">
            <button onClick={start}>もう一度</button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setCopy("コピーしました");
                } catch {
                  setCopy(url);
                }
              }}
            >
              リンクをコピー
            </button>
          </div>
          <button
            className="download"
            onClick={async () => {
              try {
                await saveResult(count, mode, gold);
                setCopy("保存した画像をXの投稿画面で添付できます");
              } catch {
                setCopy(
                  "画像を作れませんでした。リンクをコピーして共有できます。",
                );
              }
            }}
          >
            ↓ リザルト画像を保存
          </button>
          {cam && calibrated && (
            <p>
              カメラ作動中 · 両手を頭より上に1.2秒で再戦 {progress}%{" "}
              <button onClick={stop}>停止</button> 30秒後に自動停止
            </p>
          )}
          {copy && <p role="status">{copy}</p>}
          <button className="exit" onClick={back}>
            ← モード選択へ
          </button>
          {shop ?? supportLink}
        </div>
      )}
    </section>
  );
}
