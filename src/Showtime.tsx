import { finisher } from "./motion";
import { useEffect, useRef, useState } from "react";
import type { Strike } from "./App";

type Score = { name: string; points: number; matches: number };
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
  const [board, setBoard] = useState<{ top: Score[]; me: Score }>();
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
        カメラの基準設定後に参加。先着順でマッチング。勝利 +16 ／ 敗北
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
      {["ジャブ", "ジャブ", step === 3 ? "発動" : "3発目"].map((label, i) => (
        <span key={i} className={step > i ? "lit" : ""}>
          {label}
        </span>
      ))}
      <strong>
        {step === 3 && strike ? finisher(strike.move) : "直線・横・上"}
      </strong>
    </div>
  );
}

// Local canvas frames contain only rendered gameplay, never the pose video.
export type Clip = { canvas: HTMLCanvasElement; time: number }[];
export function Replay({ frames, title }: { frames: Clip; title: string }) {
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
    let stream: MediaStream | undefined,
      rec: MediaRecorder | undefined,
      link = "";
    let active = true;
    if (run === 1) {
      try {
        const type = [
          "video/mp4;codecs=avc1.42E01E",
          "video/mp4",
          "video/webm;codecs=vp8",
          "video/webm",
        ].find((m) => MediaRecorder.isTypeSupported(m));
        if (!type) throw Error();
        setExt(type.includes("mp4") ? "mp4" : "webm");
        stream = canvas.captureStream(24);
        rec = new MediaRecorder(stream, { mimeType: type });
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        rec.onstop = () => {
          stream?.getTracks().forEach((t) => t.stop());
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
        stream?.getTracks().forEach((t) => t.stop());
        setStatus("この端末ではリプレイ再生のみ利用できます");
      }
    }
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
        setPlaying(false);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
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

export function roar(ctx: AudioContext) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++)
    samples[i] = (Math.random() - 0.5) * (0.7 + 0.3 * Math.sin(i / 1600));
  const noise = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    volume = ctx.createGain();
  noise.buffer = buffer;
  filter.type = "bandpass";
  filter.frequency.value = 900;
  const t = ctx.currentTime;
  volume.gain.setValueAtTime(0.001, t);
  volume.gain.linearRampToValueAtTime(0.24, t + 0.27);
  volume.gain.exponentialRampToValueAtTime(0.001, t + 2);
  noise.connect(filter).connect(volume).connect(ctx.destination);
  noise.start();
}

// Layer the rush of air with an impact transient. The same envelope is used
// for a blocked swing, with the low end removed.
export function swingSound(ctx: AudioContext, strike: Strike) {
  const t = ctx.currentTime;
  const impact = t + (strike.special ? 0.177 : 0.123);
  const count = Math.floor(ctx.sampleRate * 0.6);
  const buffer = ctx.createBuffer(1, count, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < count; i++) samples[i] = Math.random() * 2 - 1;
  function sweep(
    at: number,
    from: number,
    to: number,
    duration: number,
    volume: number,
  ) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + duration);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + duration * 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(at);
    source.stop(at + duration);
  }
  sweep(t, 310, 2200, 0.165, 0.09);
  if (!strike.hit) return;
  sweep(impact, 2250, 210, 0.105, 0.32);
  if (strike.special) {
    if (strike.move.endsWith("upper")) sweep(impact, 160, 2500, 0.57, 0.38);
    else if (strike.move.endsWith("hook")) sweep(impact, 1900, 170, 0.47, 0.28);
    else
      for (let i = 0; i < 5; i++)
        sweep(impact + i * 0.05, 5800, 880, 0.08, 0.16 - i * 0.022);
  }
}
