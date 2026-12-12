import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";

const base = process.env.WORKER_TEST_URL ?? "http://127.0.0.1:8788";
const post = (path) => fetch(base + path, { method: "POST" });

function nextState(socket, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.removeEventListener("message", listener);
      reject(new Error("state timeout"));
    }, 5000);
    function listener(event) {
      const state = JSON.parse(event.data);
      if (!predicate(state)) return;
      clearTimeout(timer);
      socket.removeEventListener("message", listener);
      resolve(state);
    }
    socket.addEventListener("message", listener);
  });
}

async function connect(credentials) {
  const url = new URL(
    "/api/rooms/" + credentials.roomId + "/ws",
    base,
  );
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("token", credentials.token);
  const socket = new WebSocket(url);
  const state = nextState(socket, (value) => value.type === "state");
  await once(socket, "open");
  await state;
  return socket;
}

test("Worker API and two-player WebSocket", async () => {
  assert.equal((await fetch(base + "/api/health")).status, 204);
  assert.equal((await fetch(base + "/api/missing")).status, 404);
  const created = await post("/api/rooms");
  assert.equal(created.status, 201);
  const host = await created.json();
  const path = "/api/rooms/" + host.roomId + "/join";
  const joined = await post(path);
  assert.equal(joined.status, 200);
  const guest = await joined.json();
  assert.equal((await post(path)).status, 409);

  const first = await connect(host);
  let second;
  try {
    const ready = nextState(first, (state) => state.ready);
    second = await connect(guest);
    await ready;
    const hit = nextState(second, (state) => state.hp[1] === 90);
    first.send(JSON.stringify({ type: "input", action: "left_punch" }));
    assert.equal((await hit).hp[0], 100);
  } finally {
    first.close();
    second?.close();
  }
});

test("CPU remains paused until ready", async () => {
  const created = await post("/api/cpu/rooms");
  assert.equal(created.status, 201);
  const credentials = await created.json();
  const socket = await connect(credentials);
  try {
    const ready = nextState(socket, (state) => state.ready);
    socket.send(JSON.stringify({ type: "ready", ready: true }));
    assert.equal((await ready).mode, "cpu");
    const paused = nextState(socket, (state) => !state.ready);
    socket.send(JSON.stringify({ type: "ready", ready: false }));
    await paused;
  } finally {
    socket.close();
  }
});
