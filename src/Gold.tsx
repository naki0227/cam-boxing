import { useEffect, useRef, useState } from "react";
import "./gold.css";

const legal = "https://enludus.com/products/cam-boxing";
type Info = {
  enabled: boolean;
  price: number;
  sales: boolean;
  owned: boolean;
  test: boolean;
  url?: string;
  code?: string;
};
type Action = "status" | "restore" | "backup" | "checkout";
const landing = new URLSearchParams(location.search).get("gold");
let receipt =
  landing === "return"
    ? new URLSearchParams(location.hash.slice(1)).get("session")
    : null;
if (landing) history.replaceState(null, "", "/");
const option = "boxing:gold";
export function useGold() {
  const [info, update] = useState<Info>();
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(option) !== "off";
    } catch {
      return true;
    }
  });
  const [message, notice] = useState(
    landing === "cancel" ? "決済をキャンセルしました。" : "",
  );
  const [busy, wait] = useState(false);
  const [failed, error] = useState(false);
  const [backup, showCode] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const nonce = useRef("");
  async function request(action: Action, code = "") {
    wait(true);
    error(false);
    try {
      const headers: Record<string, string> = { "X-Cam-Boxing": "1" };
      if (action === "checkout") {
        nonce.current ||= crypto.randomUUID();
        headers["Idempotency-Key"] = nonce.current;
      }
      if (action === "restore") headers["X-Restore-Code"] = code;
      const r = await fetch("/api/gold/" + action, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw Error();
      const data: Info = await r.json();
      update(data);
      if (data.url && action === "checkout") {
        location.assign(data.url);
        return;
      }
      if (data.code) showCode(data.code);
      if (data.owned) {
        receipt = null;
        if (action === "restore") setOn(true);
        notice("購入を確認しました。復元コードを控えてください。");
      } else if (landing === "return") {
        notice("決済を確認中です。再購入せず、もう一度確認してください。");
        error(true);
      }
    } catch {
      error(true);
      notice(
        action === "restore" && !receipt
          ? "復元コードと通信状態をご確認ください。"
          : "決済状況を確認できません。購入済みの場合は再購入せず、再確認してください。",
      );
    } finally {
      wait(false);
    }
  }
  function check() {
    void request(receipt ? "restore" : "status", receipt || "");
  }
  useEffect(() => {
    if (landing) dialog.current?.showModal();
    check();
    const refresh = (e: PageTransitionEvent) => {
      if (e.persisted) check();
    };
    window.addEventListener("pageshow", refresh);
    return () => window.removeEventListener("pageshow", refresh);
  }, []);
  const active = !!info?.owned && on;
  const button = info?.enabled ? (
    <button
      className="goldLink"
      onClick={() => {
        showCode("");
        dialog.current?.showModal();
      }}
    >
      GOLD {info.owned ? (on ? "ON" : "OFF") : "EDITION"}
    </button>
  ) : null;
  const panel = (
    <dialog ref={dialog} className="goldShop" aria-labelledby="goldTitle">
      <button
        className="dismiss"
        onClick={() => dialog.current?.close()}
        aria-label="閉じる"
      >
        ×
      </button>
      <h2 id="goldTitle">GOLD EDITION</h2>
      <div className="loot">
        <img src="/gloves.webp" alt="ゴールドグローブ" />
        <img src="/sample.webp" alt="金色の記録画像の見本" />
      </div>
      <p>
        対戦中の自分のグローブと、15秒ラッシュで保存する記録画像がゴールドに。全5選手で使えます。強さや解放条件は変わりません。
      </p>
      {info?.test && <b>テストモード ・ 実際の請求なし</b>}
      <p role="status">{busy ? "確認中…" : message}</p>
      {failed && <button onClick={check}>購入状況を再確認</button>}
      {info?.owned ? (
        <>
          <button
            className="pay"
            aria-pressed={on}
            onClick={() => {
              try {
                localStorage.setItem(option, on ? "off" : "on");
              } catch {
                /* in memory */
              }
              setOn(!on);
            }}
          >
            {on ? "通常カラーに戻す" : "ゴールドを装備"}
          </button>
          <p>
            別の端末で使う場合は、復元コードを安全な場所に保存してください。他人には共有しないでください。
          </p>
          {backup ? (
            <input
              aria-label="復元コード"
              readOnly
              value={backup}
              onFocus={(e) => e.target.select()}
            />
          ) : (
            <button disabled={busy} onClick={() => void request("backup")}>
              復元コードを表示
            </button>
          )}
        </>
      ) : (
        info?.enabled && (
          <>
            {info.sales && !failed && (
              <>
                <p>
                  1点・買い切り・自動更新なし。カード決済完了後に有効。購入後の自己都合による返品はできません。
                </p>
                <button
                  className="pay"
                  disabled={busy}
                  onClick={() => void request("checkout")}
                >
                  ¥{info.price.toLocaleString("ja-JP")}（税込）で決済へ →
                </button>
              </>
            )}
            {!info.sales && <p>新規販売は現在準備中です。</p>}
            <details>
              <summary>購入済みの方 ・ 復元する</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = String(
                    new FormData(e.currentTarget).get("code"),
                  ).trim();
                  void request("restore", code);
                }}
              >
                <input
                  required
                  name="code"
                  placeholder="復元コード"
                  aria-label="復元コード"
                  autoComplete="off"
                  maxLength={200}
                />
                <button disabled={busy}>復元する</button>
              </form>
            </details>
          </>
        )
      )}
      <a href={legal} target="_blank" rel="noreferrer">
        特商法表記・利用規約・プライバシー
      </a>
      <a href="mailto:contact@enludus.com">購入について問い合わせる</a>
    </dialog>
  );
  return { button, panel, active };
}
