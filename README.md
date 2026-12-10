# Cam Boxing

カメラだけで動きを入力する、一人称ボクシングの試作です。MediaPipe Pose Landmarkerがブラウザ内で骨格を推定し、Go WebSocketサーバーが2人のHPと勝敗を決めます。

## 開発

Node.js 24 と Go 1.26 が必要です。ターミナルを2つ開きます。

```sh
npm ci
npm run dev
```

```sh
cd server
go run .
```

http://localhost:5173 を開き、カメラを起動します。顔と両肩、両腕が映る位置で「構えて基準を設定」を押してください。「CPUと対戦」でひとり用の試合を開始できます。CPUは基準設定が完了するまで攻撃しません。友達と対戦する場合は片方がルームを作り、もう片方が招待URLから参加します。ローカルの招待URLは同じマシン内での確認用です。別端末との対戦にはHTTPS/WSSで同一オリジンにWeb画面とGo APIを公開する必要があります。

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

トークンは招待URLに含めず、そのタブのsessionStorageに保持します。サーバーは単一プロセス・メモリ内でルームを管理し、再起動で消えます。WebSocket認証はトークンで行い、同一トークンの二重接続は拒否します。入力の本物らしさは検証できないため、競技用の不正対策は今後の課題です。

## 検証

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
cd server
test -z "$(gofmt -l .)"
go vet ./...
go test ./...
go test -race ./...
go build ./...
```

詳細な判断と残課題は [ADR](docs/adr-001-mvp-architecture.md)、[TODO](docs/TODO.md) を参照してください。
