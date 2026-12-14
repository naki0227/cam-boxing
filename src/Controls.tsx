import type { RefObject } from "react";
import { ActionSymbol, CameraGuide } from "./Visuals";
import { moves as labels, type Motion } from "./motion";

type Props = {
  video: RefObject<HTMLVideoElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  cameraStatus: string;
  canCalibrate: boolean;
  reversed: boolean;
  onReverse: () => void;
  networkStatus: string;
  calibrated: boolean;
  motion: Motion;
  canJoin: boolean;
  inviteURL: string;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onCalibrate: () => void;
  onEnterRoom: (choice: "create" | "join" | "cpu") => void;
};

export function Controls({
  video,
  canvas,
  cameraStatus,
  canCalibrate,
  reversed,
  onReverse,
  networkStatus,
  calibrated,
  motion,
  canJoin,
  inviteURL,
  onStartCamera,
  onStopCamera,
  onCalibrate,
  onEnterRoom,
}: Props) {
  return (
    <section className="controls">
      <div className="card camera-card">
        <div className="card-heading">
          <div className="card-title">
            <span className="card-icon">
              <ActionSymbol kind="camera" />
            </span>
            <div>
              <small>01 / SETUP</small>
              <h2>カメラをつなぐ</h2>
            </div>
          </div>
          <span className="status-tag">{cameraStatus}</span>
        </div>
        <div className="camera-frame">
          {cameraStatus === "停止中" && (
            <div className="camera-empty">
              <CameraGuide />
              <strong>あなたの動きを読み取ります</strong>
              <span>顔と両肩を映してください</span>
            </div>
          )}
          <video ref={video} playsInline muted aria-label="自分のカメラ映像" />
          <canvas ref={canvas} width={640} height={480} aria-hidden="true" />
          {calibrated && (
            <span className="cameraMove">
              {labels[motion.punch ?? motion.stance]}
            </span>
          )}
        </div>
        <div className="button-row">
          {cameraStatus === "停止中" ? (
            <button onClick={onStartCamera}>
              カメラを起動 <span aria-hidden="true">↗</span>
            </button>
          ) : (
            <button
              className="secondary"
              onClick={onStopCamera}
              disabled={cameraStatus === "モデルを読み込み中"}
            >
              カメラを停止
            </button>
          )}
          <button
            onClick={onCalibrate}
            className="secondary"
            disabled={!canCalibrate}
          >
            {calibrated ? "位置を合わせ直す" : "今の位置で設定"}
          </button>
        </div>
        <button
          type="button"
          className="secondary swapHands"
          aria-pressed={reversed}
          onClick={onReverse}
        >
          {reversed ? "左右を元に戻す" : "パンチの左右を入れ替える"}
        </button>
        <p className="hint setup-hint">
          {calibrated
            ? "左でジャブ、右でストレート。拳をまっすぐ前に出し、構えに戻そう。"
            : "顔と両肩で自動設定。右手に「右」と出るか確認しよう。"}
        </p>
      </div>
      <div className="side-stack">
        <div className="card match-card">
          <div className="card-heading">
            <div className="card-title">
              <span className="card-icon coral">
                <ActionSymbol kind="invite" />
              </span>
              <div>
                <small>02 / MATCH</small>
                <h2>対戦を選ぶ</h2>
              </div>
            </div>
            <span className="status-tag">{networkStatus}</span>
          </div>
          <p>CPUと練習するか、招待リンクで友達と対戦しよう。</p>
          <div className="button-row">
            <button onClick={() => onEnterRoom("cpu")}>
              CPUと対戦 <span aria-hidden="true">↗</span>
            </button>
            <button className="secondary" onClick={() => onEnterRoom("create")}>
              ルームを作る <span aria-hidden="true">↗</span>
            </button>
            {canJoin && (
              <button className="secondary" onClick={() => onEnterRoom("join")}>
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
        <div className="card tracking-card">
          <div className="card-heading">
            <div className="card-title">
              <span className="card-icon blue">
                <ActionSymbol kind="motion" />
              </span>
              <div>
                <small>03 / MOTION</small>
                <h2>動きを読み取る</h2>
              </div>
            </div>
            <span className="status-tag">
              {calibrated ? "READY" : "STANDBY"}
            </span>
          </div>
          <div className="readout">
            <span>いまの動き</span>
            <strong>{labels[motion.punch ?? motion.stance]}</strong>
          </div>
          <div className="readout">
            <span>トラッキング</span>
            <strong>{Math.round(motion.confidence * 100)}%</strong>
          </div>
          <div className="motion-chips">
            <span>
              拳を伸ばす <b>PUNCH</b>
            </span>
            <span>
              両手を上げる <b>GUARD</b>
            </span>
            <span>
              頭を下げる <b>DUCK</b>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
