import { type Score, sixteenth } from "./score";
import type { RefObject } from "react";
import { finisher } from "./motion";
import { useEffect, useRef, useState } from "react";
import type { Strike } from "./App";

type Rating = { name: string; points: number; matches: number };
export function League({
  join,
  ready,
  ended,
  ranked,
}: {
  join: () => void;
  ready: boolean;
  ended: boolean;
  ranked: boolean;
}) {
  const [board, setBoard] = useState<{ top: Rating[]; me: Rating }>();
  const [failed, setFailed] = useState(false);
  const [refresh, update] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/league", { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        setBoard(data);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [ended, ranked, refresh]);
  return (
    <details
      className="manual league"
      onToggle={(e) => {
        if (e.currentTarget.open) update((n) => n + 1);
      }}
    >
      <summary>WORLD LEAGUE ランクマッチ・世界ランキング</summary>
      <p>
        カメラ操作の場合は基準設定後に参加。先着順でマッチング。勝利 +16 ／ 敗北
        −16。開始後の切断は敗北です。記録はこのサーバーが再起動するまで有効です。
      </p>
      {board?.me.name && (
        <p>
          あなた {board.me.name} · {board.me.points} PT
        </p>
      )}
      <button disabled={!ready} onClick={join}>
        ランクマッチに参加
      </button>
      {failed ? (
        <p>ランキングに接続できません</p>
      ) : (
        <ol>
          {board?.top.map((row) => (
            <li key={row.name}>
              {row.name} · {row.matches} 戦 <b>{row.points} PT</b>
            </li>
          ))}
        </ol>
      )}
      {board?.top.length === 0 && <p>まだ試合結果はありません。</p>}
    </details>
  );
}

export function Command({ strike }: { strike?: Strike }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    setStep(strike?.special ? 3 : (strike?.jabs ?? 0));
    const id = setTimeout(() => setStep(0), strike?.special ? 1100 : 720);
    return () => clearTimeout(id);
  }, [strike?.seq, strike?.jabs, strike?.special]);
  return (
    <div className="command" aria-label="必殺技の入力">
      {["ジャブ", "ジャブ", step === 3 ? "発動" : "右パンチ"].map(
        (label, i) => (
          <span key={i} className={step > i ? "lit" : ""}>
            {label}
          </span>
        ),
      )}
      {step === 2 && <i key={strike?.seq} aria-hidden="true" />}
      <strong>
        {step === 3 && strike
          ? finisher(strike.move)
          : step === 2
            ? "今だ！"
            : "必殺技"}
      </strong>
    </div>
  );
}

// Local canvas frames contain only rendered gameplay, never the pose video.
export type Clip = {
  canvas: HTMLCanvasElement;
  time: number;
  own?: Strike;
  enemy?: Strike;
}[];
export function Replay({
  frames,
  title,
  audio,
  enabled,
}: {
  frames: Clip;
  title: string;
  audio: RefObject<Score | null>;
  enabled: boolean;
}) {
  const player = useRef<HTMLCanvasElement>(null);
  const [run, setRun] = useState(1);
  const [url, setUrl] = useState("");
  const [ext, setExt] = useState("webm");
  const [playing, setPlaying] = useState(true);
  const [status, setStatus] = useState("");
  useEffect(() => {
    const canvas = player.current;
    if (!canvas || !frames.length) return;
    canvas.scrollIntoView({ block: "nearest" });
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = frames[0].canvas.width;
    canvas.height = frames[0].canvas.height;
    const chunks: Blob[] = [];
    const score = enabled ? audio.current : null;
    let mix: MediaStreamAudioDestinationNode | undefined;
    let own = 0,
      enemy = 0;

    let stream: MediaStream | undefined,
      rec: MediaRecorder | undefined,
      link = "";
    let active = true;
    if (run === 1) {
      try {
        const type = [
          ...(score
            ? [
                "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
                "video/webm;codecs=vp8,opus",
              ]
            : []),
          "video/mp4;codecs=avc1.42E01E",
          "video/mp4",
          "video/webm;codecs=vp8",
          "video/webm",
        ].find((m) => MediaRecorder.isTypeSupported(m));
        if (!type) throw Error();
        setExt(type.includes("mp4") ? "mp4" : "webm");
        stream = canvas.captureStream(24);
        if (
          score &&
          score.ctx instanceof AudioContext &&
          score.ctx.createMediaStreamDestination
        ) {
          mix = score.ctx.createMediaStreamDestination();
          score.master.connect(mix);
          stream.addTrack(mix.stream.getAudioTracks()[0]);
        }
        rec = new MediaRecorder(stream, { mimeType: type });
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        rec.onstop = () => {
          stream?.getTracks().forEach((t) => t.stop());
          if (mix && score) score.master.disconnect(mix);
          mix = undefined;
          if (!active) return;
          if (!chunks.length) {
            setStatus("動画を生成できませんでした");
            return;
          }
          link = URL.createObjectURL(new Blob(chunks, { type }));
          setUrl(link);
        };
        rec.start();
      } catch {
        if (mix && score) score.master.disconnect(mix);
        mix = undefined;
        stream?.getTracks().forEach((t) => t.stop());
        setStatus("この端末ではリプレイ再生のみ利用できます");
      }
    }
    // Keep the soundtrack on the audio clock even when WebGL drops frames.
    let beat = 0,
      next = 0;
    const music = window.setInterval(() => {
      if (score?.ctx.state !== "running") return;
      if (next < score.ctx.currentTime) next = score.ctx.currentTime + 0.01;
      while (next < score.ctx.currentTime + 0.14) {
        score.tick(beat++, next, "fight");
        next += sixteenth;
      }
    }, 45);
    const start = performance.now();
    let i = 0,
      raf = 0;
    const draw = (time: number) => {
      const elapsed = (time - start) * 0.6;
      while (
        i + 1 < frames.length &&
        frames[i + 1].time - frames[0].time <= elapsed
      )
        i++;
      const frame = frames[i];
      if (score?.ctx.state === "running") {
        if (frame.own?.seq && frame.own.seq !== own) {
          own = frame.own.seq;
          score.punch(frame.own);
        }
        if (frame.enemy?.seq && frame.enemy.seq !== enemy) {
          enemy = frame.enemy.seq;
          score.punch(frame.enemy);
        }
      }
      ctx.drawImage(frames[i].canvas, 0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#060606c9";
      ctx.fillRect(0, 0, canvas.width, 35);
      ctx.fillStyle = "#fff";
      ctx.font = "italic bold 16px sans-serif";
      ctx.fillText("CAM BOXING   /   REPLAY   ×0.6", 12, 24);
      if (i === frames.length - 1) {
        ctx.fillStyle = "#090909bc";
        ctx.fillRect(0, canvas.height * 0.4, canvas.width, canvas.height * 0.2);
        ctx.fillStyle = "#ff4936";
        ctx.font = "italic bold 32px sans-serif";
        ctx.fillText(title, 16, canvas.height * 0.5 + 10, canvas.width - 32);
      }
      if (elapsed < frames[frames.length - 1].time - frames[0].time + 450)
        raf = requestAnimationFrame(draw);
      else {
        if (rec?.state === "recording") rec.stop();
        clearInterval(music);
        setPlaying(false);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      clearInterval(music);
      active = false;
      cancelAnimationFrame(raf);
      if (rec?.state === "recording") rec.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [frames, run, title]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const tweet = new URLSearchParams({
    text: title + " 🥊 #CamBoxing",
    url: location.origin + "/?arena=1",
  });
  return (
    <section className="replay">
      <canvas ref={player} aria-label="試合終盤のスロー再生" />
      <div>
        <h2>FIGHT REPLAY</h2>
        <button
          disabled={playing}
          onClick={() => {
            setRun((n) => n + 1);
            setPlaying(true);
          }}
        >
          {playing ? "再生中…" : "もう一度見る"}
        </button>
        {url && (
          <a download={"cam-boxing." + ext} href={url}>
            ↓ 動画を保存
          </a>
        )}
        <a
          target="_blank"
          rel="noreferrer"
          href={"https://twitter.com/intent/tweet?" + tweet}
        >
          𝕏 に投稿 ↗
        </a>
        <p>{status || "動画は保存後、Xの投稿画面で添付できます。"}</p>
      </div>
    </section>
  );
}
