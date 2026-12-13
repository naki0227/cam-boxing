# ADR 002: Cloudflare Workers への移行

2026-12-12 / 提案・実装中

## 背景

Go の HTTP/WebSocket サーバーを常時起動する費用を避け、既存の独自ドメインで無料枠を使って公開したい。カメラ推論と描画は引き続きブラウザ内で行う。

## 判断

- TypeScript の Worker と SQLite-backed Durable Objects を使う。ルームごとにオブジェクトを分け、対戦状態と接続を管理する。WebSocket Hibernation API を利用する。
- 既存 API とゲームルールを維持し、Go 版は比較・移行中のローカル開発用に残す。
- ルームIDは Durable Object ID に変更する。Go 版の招待URL・セッションは引き継がない。
- ルームの寿命は作成から30分とし、CPU戦は準備完了時だけアラームを使う。CPUの周期は厳密なリアルタイム保証ではない。
- 既存の Vite 静的資産と同一オリジンの API を Workers から配信する。公開先候補は boxing.enludus.com。

## 比較

Go と Tunnel は自宅PCの稼働に依存する。Containers は有料となるため今回の優先条件に合わない。Durable Objects は無料枠を利用できるが、メッセージ・アラーム・ストレージ操作の上限がある。無料枠内での実測が必要。

## リスク・見直し条件

- CPU の750ms周期をアラームで再現するとリクエストと書き込みを消費する。負荷が高ければCPU戦をブラウザに移す。
- ルーム作成の濫用対策、WebSocketトークンのURL露出、Cloudflareランタイム統合テストは公開前の必須事項。
- 既存ドメインや無料プランの設定を確認してから公開する。既存ルームの移行は行わない。
- 問題があればデプロイを停止し、Go 版のローカル開発に戻す。

参考: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)、[WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)。
