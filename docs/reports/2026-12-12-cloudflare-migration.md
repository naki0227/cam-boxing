# Cloudflare 移行作業報告

実測日時: 2026年12月12日 22時33分45秒 JST

目的: Go の常時起動を不要にし、Workers 無料枠で公開するための移行。

## 変更

- worker/game.ts・game.test.ts: 対戦ルールと認証の移植、単体テスト。
- worker/room.ts・index.ts: Durable Objects、WebSocket Hibernation、状態保存、期限、HTTP API。
- cloudflare.config.ts: SQLite-backed Durable Objects、独自ドメイン、IP単位のレート制限、クエリのログ抑制。
- package.json・package-lock.json・Vite・tsconfig: cf 1.1.0 と Cloudflare Vite plugin 2.0.3 を固定。Go版は dev:go で利用可能。
- scripts/worker-smoke.mjs・CI: HTTP/WebSocket統合テスト、dry-run、明示的な有効化とCI成功を条件とする自動デプロイ。
- README・ADR・TODO: 手順と残作業。

## 検証

GitHub Actions上で npm ci、format:check、lint、typecheck、npm test（7件）、build、cf deploy --prebuilt --dry-run、Worker API/WebSocket統合テスト（2件）成功を確認。Go版コードは未変更。最終コミットのCIも確認すること。

ローカル環境ではネットワーク制限により依存取得不可のため、GitHub Actionsを利用。Cloudflare側で enludus.com が有効、boxing.enludus.com の既存DNSおよびWorkerドメインがないことを確認した。Workersの契約プランはBilling権限不足で未確認。公開・DNS変更は未実施。

## 次の作業

PRの最終CIとレビューを確認し、Workers Freeプラン、GitHub Actionsの認証設定、実機HTTPS/WSS、レート制限、トークンのログ抑制を検証する。CPUアラームの使用量も確認する。最初にREADME、ADR 002、worker/room.ts、CIを読む。

Vault: 開発方針とKnowledge-Capture-Workflowを参照。運用確認前のため更新は保留。
