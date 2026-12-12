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

export function Rush({
  punch,
  calibrated,
}: {
  punch: RefObject<() => void>;
  calibrated: boolean;
}) {
  const [mode, setMode] = useState<Mode>(invited);
  const [phase, setPhase] = useState<"idle" | "play" | "done">("idle");
  const [count, setCount] = useState(0);
  const [left, setLeft] = useState(15);
  const [copy, setCopy] = useState("");
  const end = useRef(0);
  const score = useRef(0);
  const panel = useRef<HTMLElement>(null);
  function hit() {
    const now = performance.now();
    if (now >= end.current - 15000 && now < end.current)
      setCount(++score.current);
  }
  useEffect(() => {
    if (phase !== "play") return;
    if (mode === "cam") punch.current = hit;
    const timer = setInterval(() => {
      const ms = end.current - performance.now();
      setLeft(Math.max(0, Math.ceil(ms / 100) / 10));
      if (ms <= 0) {
        clearInterval(timer);
        try {
          localStorage.setItem(
            "rush:" + mode,
            String(Math.max(best(mode), score.current)),
          );
        } catch {
          /* Private browsing */
        }
        setPhase("done");
      }
    }, 40);
    return () => {
      clearInterval(timer);
      punch.current = () => {};
    };
  }, [mode, phase, punch]);
  function start() {
    score.current = 0;
    setCount(0);
    setCopy("");
    const delay = mode === "cam" ? 3000 : 0;
    end.current = performance.now() + 15000 + delay;
    setLeft(15 + delay / 1000);
    setPhase("play");
    panel.current?.scrollIntoView({ block: "center" });
  }
  const label = mode === "cam" ? "カメラ" : "タップ";
  const goal = mode === invited ? target : null;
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
  return (
    <section id="rush" className="rush" ref={panel}>
      <div>
        <b className="eyebrow">15 SEC RUSH / {label}</b>
        <h2>
          {phase === "done"
            ? goal === null
              ? "ラッシュ終了！"
              : count > goal
                ? "記録更新！"
                : count === goal
                  ? "引き分け！"
                  : "あと" + (goal - count + 1) + "発で勝利！"
            : phase === "play"
              ? left > 15
                ? "構えて！ " + Math.ceil(left - 15)
                : "残り " + left.toFixed(1) + " 秒"
              : goal === null
                ? "15秒で何発打てる？"
                : goal + "発を超えられる？"}
        </h2>
        <p>
          自己ベスト {best(mode)} 発
          {goal !== null && " · 挑戦記録 " + goal + " 発"}
        </p>
        {phase === "idle" && (
          <p>
            {mode === "tap"
              ? "スタート後、丸い的を連打！"
              : "周囲を空け、無理のない速さでシャドーボクシング。開始まで3秒。"}
          </p>
        )}
        <div className="actions">
          {phase !== "play" && (
            <>
              {mode === "cam" && !calibrated ? (
                <a href="#setup">カメラを起動して基準を設定 ↓</a>
              ) : (
                <button onClick={start}>
                  {phase === "done" ? "もう一度" : label + "でスタート"}
                </button>
              )}
              {phase === "idle" && (
                <button
                  className="switch"
                  onClick={() => setMode(mode === "tap" ? "cam" : "tap")}
                >
                  {mode === "tap" ? "カメラ" : "タップ"}に切替
                </button>
              )}
              {phase === "done" && (
                <>
                  <a
                    className="share"
                    target="_blank"
                    rel="noreferrer"
                    href={"https://twitter.com/intent/tweet?" + tweet}
                  >
                    𝕏 で挑戦状を送る
                  </a>
                  <button
                    className="switch"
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
                  <button
                    className="switch"
                    onClick={() => {
                      setPhase("idle");
                      setCount(0);
                      setCopy("");
                    }}
                  >
                    モード選択
                  </button>
                </>
              )}
            </>
          )}
        </div>
        {copy && <p role="status">{copy}</p>}
        {phase !== "play" && (
          <div className="links">
            <a href="#match">CPU・友達と対戦 ↓</a>
            {support && /^https:\/\/buy\.stripe\.com\//.test(support) && (
              <a href={support} rel="noreferrer" target="_blank">
                開発を応援する ↗
              </a>
            )}
          </div>
        )}
      </div>
      <button
        aria-label="パンチ"
        className="pad"
        disabled={mode !== "tap" || phase !== "play"}
        onClick={hit}
      >
        <strong key={count}>{phase === "idle" ? "15" : count}</strong>
        {phase === "idle" ? "SEC" : "HITS"}
      </button>
      {phase === "play" && (
        <div
          className="clock"
          style={{ width: Math.min(left / 15, 1) * 100 + "%" }}
        />
      )}
    </section>
  );
}
