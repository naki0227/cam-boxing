import { board, record, queue, ladder } from "./league";
import type { Fighter } from "../src/fighters";
import { DurableObject } from "cloudflare:workers";
import {
  apply,
  advance,
  finish,
  authenticate,
  CPU_INTERVAL,
  cpuAction,
  createRoom,
  join,
  setReady,
  snapshot,
  type Mode,
  type Room,
  type Slot,
} from "./game";

function socketSlot(socket: WebSocket): Slot | null {
  const value: unknown = socket.deserializeAttachment();
  return value === 0 || value === 1 ? value : null;
}

export class BoxingRoom extends DurableObject {
  match(account: string, id: string) {
    return queue(this.ctx.storage, account, id);
  }
  scores(account: string) {
    return board(this.ctx.storage, account);
  }
  report(id: string, accounts: string[], winner: number) {
    record(this.ctx.storage, id, accounts, winner);
  }
  cancel(id: string) {
    if (this.ctx.storage.kv.get<{ id: string }>("next")?.id === id)
      this.ctx.storage.kv.delete("next");
  }
  private load(): Room | undefined {
    const room = this.ctx.storage.kv.get<Room>("room");
    // Old sessions have no round clock and are not compatible with this protocol.
    return room?.elapsed === undefined ? undefined : room;
  }

  private save(room: Room): void {
    this.ctx.storage.kv.put("room", room);
  }

  private connected(): [boolean, boolean] {
    const sockets = this.ctx.getWebSockets();
    return [0, 1].map((slot) =>
      sockets.some(
        (socket) => socketSlot(socket) === slot && socket.readyState === 1,
      ),
    ) as [boolean, boolean];
  }

  private broadcast(room: Room, event: string): void {
    const connected = this.connected();
    for (const socket of this.ctx.getWebSockets()) {
      const slot = socketSlot(socket);
      if (slot !== null && socket.readyState === 1) {
        try {
          socket.send(JSON.stringify(snapshot(room, slot, connected, event)));
        } catch {
          socket.close(1011, "send failed");
        }
      }
    }
  }

  private async schedule(room: Room) {
    const active = room.lastTick !== null && !room.ended;
    const next = active
      ? Math.min(
          Date.now() + (room.mode === "cpu" ? CPU_INTERVAL : 1000),
          room.expiresAt,
        )
      : room.expiresAt;
    if (room.ended && room.ranked) {
      await this.ctx.exports.BoxingRoom.getByName(ladder).report(
        room.id,
        room.players.map((p) => p!.account),
        room.winner,
      );
    }
    await this.ctx.storage.setAlarm(next);
  }

  async create(
    mode: Mode,
    skin: Fighter,
    account = "",
  ): Promise<{ roomId: string; token: string }> {
    if (this.load()) throw new Error("room already initialized");
    const room = createRoom(
      this.ctx.id.toString(),
      mode,
      Date.now(),
      skin,
      account,
    );
    this.save(room);
    await this.schedule(room);
    return { roomId: room.id, token: room.players[0].token };
  }

  joinRoom(
    skin: Fighter,
    account = "",
  ): { status: 200; roomId: string; token: string } | { status: 404 | 409 } {
    const room = this.load();
    if (!room || room.expiresAt <= Date.now()) return { status: 404 };
    if (room.ranked && !this.connected()[0]) return { status: 404 };
    const token = join(room, skin, account);
    if (!token) return { status: 409 };
    this.save(room);
    return { status: 200, roomId: room.id, token };
  }

  fetch(request: Request): Response {
    const room = this.load();
    if (!room || room.expiresAt <= Date.now()) {
      return new Response("room not found", { status: 404 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("websocket required", { status: 426 });
    }
    const token = new URL(request.url).searchParams.get("token") ?? "";
    const slot = authenticate(room, token);
    if (slot === null || this.connected()[slot]) {
      return new Response("invalid or active token", { status: 401 });
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(slot);
    if (room.mode === "pvp" && this.connected().every(Boolean) && !room.ended) {
      room.started = true;
      room.lastTick = Date.now();
      this.save(room);
      this.ctx.waitUntil(this.schedule(room));
    }
    this.broadcast(room, "connected");
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(
    socket: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const room = this.load();
    const slot = socketSlot(socket);
    if (!room || room.expiresAt <= Date.now()) {
      socket.close(1008, "room expired");
      return;
    }
    if (slot === null || typeof message !== "string" || message.length > 256)
      return;
    let input: unknown;
    try {
      input = JSON.parse(message);
    } catch {
      return;
    }
    if (!input || typeof input !== "object" || room.ended) return;
    advance(room, Date.now());
    if (room.ended) {
      this.save(room);
      this.broadcast(room, "end");
      await this.schedule(room);
      return;
    }
    if (
      "type" in input &&
      input.type === "ready" &&
      "ready" in input &&
      typeof input.ready === "boolean"
    ) {
      if (room.ready === input.ready || !setReady(room, slot, input.ready))
        return;
      room.lastTick = input.ready ? Date.now() : null;
      this.save(room);
      await this.schedule(room);
      this.broadcast(room, "ready");
      return;
    }
    if (
      "type" in input &&
      input.type === "input" &&
      "action" in input &&
      typeof input.action === "string" &&
      input.action.length <= 32 &&
      apply(room, slot, input.action, Date.now(), this.connected())
    ) {
      this.save(room);
      if (room.ended) await this.schedule(room);
      this.broadcast(room, input.action);
    }
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    const slot = socketSlot(socket);
    const room = this.load();
    if (slot === null || !room || this.connected()[slot]) return;
    advance(room, Date.now());
    room.lastTick = null;
    if (room.ranked && !room.ended) {
      if (room.started) finish(room, 1 - slot, "FORFEIT");
      else
        this.ctx.waitUntil(
          this.ctx.exports.BoxingRoom.getByName(ladder).cancel(room.id),
        );
    }
    const player = room.players[slot];
    if (player) player.stance = "neutral";
    if (room.mode === "cpu") {
      room.ready = false;
      room.cpuStep = 0;
      if (room.players[1]) room.players[1].stance = "neutral";
    }
    this.save(room);
    await this.schedule(room);
    this.broadcast(room, "disconnected");
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    socket.close(1011, "connection error");
  }

  async alarm(): Promise<void> {
    const room = this.load();
    if (!room) return;
    const now = Date.now();
    if (now >= room.expiresAt) {
      for (const socket of this.ctx.getWebSockets()) {
        socket.close(1000, "room expired");
      }
      this.ctx.storage.kv.delete("room");
      return;
    }
    if (room.lastTick !== null && !room.ended) {
      const connected = this.connected();
      advance(room, now);
      let event = "tick";
      if (!connected[0] || (!connected[1] && room.mode === "pvp"))
        room.lastTick = null;
      else if (room.mode === "cpu" && room.ready && !room.ended) {
        event = cpuAction(room);
        apply(room, 1, event, now, connected);
      }
      this.save(room);
      this.broadcast(room, event);
    }
    await this.schedule(room);
  }
}
