# Cam Boxing

カメラだけで動きを入力する、一人称ボクシングの試作です。MediaPipe Pose Landmarkerがブラウザ内で骨格を推定し、TypeScriptのCloudflare Workers / Durable Objectsが2人のHPと勝敗を決める構成へ移行中です。既存Goサーバーも比較用に残しています。

## 開発

Node.js 24 が必要です。Workers版のローカル開発は次のコマンドを使います。

```sh
npm ci
npm run dev
```

Go版を使う場合は、別ターミナルで `cd server && go run .`（Go 1.26）を実行し、Web側を `npm run dev:go` で起動します。

http://localhost:5173 を開き、カメラを起動します。顔と両肩、両腕が映る位置で「構えて基準を設定」を押してください。「CPUと対戦」でひとり用の試合を開始できます。CPUは基準設定が完了するまで攻撃しません。友達と対戦する場合は片方がルームを作り、もう片方が招待URLから参加します。ローカルの招待URLは同じマシン内での確認用です。別端末との対戦にはHTTPS/WSSで同一オリジンにWeb画面とAPIを公開する必要があります。

## 操作とルール

- 左右の拳をカメラ方向へ伸ばすとパンチ。サーバーで450msの連打制限を設けています。
- 両手を顔に近づけるとガード、頭を下げるとダック、左右へ動かすとウィーブです。
- 攻撃時、相手が防御姿勢でなければ10HP減ります。HPが0になると終了します。
- CPUは一定のリズムでガードと左右パンチを繰り返します。カメラを停止するとCPU対戦も一時停止します。
- カメラ映像・骨格点はサーバーに送信しません。モデルとWASMはGoogle/CDNから読み込みます。サーバーに送るのはアクション名です。

## APIと構成

| API                                | 内容                                                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/rooms`                  | ルームIDと作成者トークンを返す（201）                                                                                                          |
| `POST /api/cpu/rooms`              | CPU対戦ルームIDとプレイヤートークンを返す（201）                                                                                               |
| `POST /api/rooms/{id}/join`        | 参加者トークンを返す（200、満員時409）                                                                                                         |
| `GET /api/rooms/{id}/ws?token=...` | WebSocket。入力 `{"type":"input","action":"left_punch"}`、CPU戦の開始・停止 `{"type":"ready","ready":true/false}`、状態 `{"type":"state",...}` |
| `GET /api/health`                  | 204                                                                                                                                            |

トークンは招待URLに含めず、そのタブのsessionStorageに保持します。Workers版はルームごとのDurable Objectで状態を管理し、作成から30分で失効します。Go版は単一プロセスのメモリ内で管理し、再起動で消えます。WebSocket認証はトークンで行い、同一トークンの二重接続は拒否します。入力の本物らしさは検証できないため、競技用の不正対策は今後の課題です。

## デプロイ（移行検証後）

Cloudflare Workers Free と `boxing.enludus.com` のカスタムドメインを想定します。Cloudflare CLI で `npx cf auth login` を実行し、無料プランとドメイン管理権限を確認してください。CI成功・公開前のTODO確認後に `npm run deploy` を実行します。Go版のセッションは引き継ぎません。

GitHub Actionsからの自動公開は既定で無効です。無料プラン確認後、リポジトリ変数 `ENABLE_CLOUDFLARE_DEPLOY=true`、`CLOUDFLARE_ACCOUNT_ID` とSecret `CLOUDFLARE_API_TOKEN` を設定すると、mainへのpush時にWeb/GoのCIを通過したビルドを公開します。トークン値はコードに記録しません。

## 検証

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
# Workers を別ターミナルで起動: npm run dev -- --port 8788
npm run test:worker
cd server
test -z "$(gofmt -l .)"
go vet ./...
go test ./...
go test -race ./...
go build ./...
```

詳細な判断と残課題は [ADR 001](docs/adr-001-mvp-architecture.md)、[ADR 002](docs/adr-002-cloudflare-deployment.md)、[TODO](docs/TODO.md) を参照してください。
