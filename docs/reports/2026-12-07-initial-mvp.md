# 初期MVP作業報告

実測日時: 2026年12月07日 16時23分24秒

目的: カメラ操作のオンライン1対1ボクシング試作を開始する。

変更: CI基盤（`.github/workflows/ci.yml`、Web/Go設定）を先にコミット。続いて `src/` にPose追跡・動作判定・3D画面・招待UI、`server/` にルーム・WebSocket・サーバー側HP判定を追加。Vaultの新規リポジトリ用テンプレートを導入。判断はADR、残作業はTODOに記録。

設計意図と影響: 映像と骨格点は端末内処理、サーバーには動作名のみを送る。トークンで2人のルームを区別し、HP/勝敗をサーバーで計算する。他の既存リポジトリへの変更なし。

確認結果: `npm ci`、`npm run format:check`、`npm run lint`、`npm run typecheck`、`npm test`（3件）、`npm run build`、`go vet ./...`、`go test ./...`、`go test -race ./...`（3件）、`go build ./...` がローカルで成功。HTTP作成/参加と2つのWebSocket間でダメージ同期を実接続で確認。ブラウザで3D画面の表示、招待リンクでの参加、両画面のFIGHT表示を確認。

CI: Webの整形・lint・型検査・test・build、Goのfmt・vet・test・race test・buildを構成。2026年12月07日 16時45分13秒に、GitHub Actionsの初回実行（run 47774226652）が成功したことを確認。

未解決: 実機カメラでの認識精度と操作感、別端末HTTPS対戦は未検証。アクション偽装、ルーム永続化・期限管理、WebSocket URL内トークンは公開前の課題。初回依存導入時のnpm監査でmoderateが9件報告されたが、修正版に更新後の監査では0件。

次回最初に読むファイル: `docs/TODO.md`、`src/motion.ts`、`src/App.tsx`、`server/game.go`。最初のコマンド: `npm test` と `cd server && go test -race ./...`。実機カメラで判定しきい値を調整する。

Vault: `00-Start-Here.md`、`01-Engineering/Engineering-Review-Principles.md`、`01-Engineering/Knowledge-Capture-Workflow.md`、`02-Projects/Noh-Live2D.md` を参照。既存のCam Boxingノートはなかったため、確認済みの試作範囲と未検証事項を `02-Projects/Repository-Memories/cam-boxing.md` に記録し、ドラフトPR #80を作成。Vaultのmainには未反映。

追記: ユーザー指定の公開リポジトリ `naki0227/cam-boxing` のmainへ4コミットを反映し、リモート先頭がローカルの `1f5eb3b` と一致することを確認。Webサービスとしてのデプロイは未実施。
