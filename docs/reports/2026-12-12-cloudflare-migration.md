# Cloudflare 移行作業報告

実測日時: 2026年12月12日 22時26分21秒 JST

目的: Go の常時起動を不要にし、Workers 無料枠での公開に向けて移行する。

## 変更

- worker/game.ts と worker/game.test.ts: 対戦ルール、認証、CPUリズムの移植と単体テスト。
- worker/room.ts と worker/index.ts: ルーム単位の永続状態、WebSocket、HTTPルーティング、期限管理。
- cloudflare.config.ts: SQLite-backed Durable Objects と独自ドメイン候補。
- ADR、TODO: 採用理由、既存Go版との違い、公開前の残作業。

## 確認・未確認

既存 main の CI は成功を確認。ローカル実行環境は GitHub/npm へのネットワーク接続がなく、変更後の npm ci、format、lint、typecheck、test、build および Cloudflare ランタイム検証は未実行。公開・DNS変更は未実施。

次回は worker/game.test.ts、worker/room.ts、cloudflare.config.ts と ADR 002 を読み、Cloudflare CLI/Vite プラグインの依存・ロックファイルを確定して既存 CI と Workers の統合テストを実行する。トークンのログ露出、レート制限、無料枠、CPU周期、実機HTTPS/WSSを確認してから公開する。

Vault: 既存の開発方針と Knowledge-Capture-Workflow を参照。移行は未検証のため確定知識としての更新は保留。
