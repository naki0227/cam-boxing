# Cam Boxing

カメラだけで動きを入力する、一人称ボクシングの試作です。

## 開発

Node.js 24 と Go 1.26 が必要です。

```sh
npm ci
npm run dev
cd server && go run .
```

フロントエンドは http://localhost:5173、Goサーバーは http://localhost:8080 です。カメラはlocalhostまたはHTTPSで使用します。映像と骨格点はブラウザ内で処理し、サーバーにはゲーム操作のみ送ります。
