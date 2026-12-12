import { DurableObject } from "cloudflare:workers";
import {
  apply,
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
  private load(): Room | undefined {
    return this.ctx.storage.kv.get<Room>("room");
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

  private async schedule(room: Room): Promise<void> {
    const next =
      room.mode === "cpu" && room.ready && !room.ended && this.connected()[0]
        ? Math.min(Date.now() + CPU_INTERVAL, room.expiresAt)
        : room.expiresAt;
    await this.ctx.storage.setAlarm(next);
  }

  async create(mode: Mode): Promise<{ roomId: string; token: string }> {
    if (this.load()) throw new Error("room already initialized");
    const room = createRoom(this.ctx.id.toString(), mode, Date.now());
    this.save(room);
    await this.schedule(room);
    return { roomId: room.id, token: room.players[0].token };
  }

  joinRoom():
    | { status: 200; roomId: string; token: string }
    | { status: 404 | 409 } {
    const room = this.load();
    if (!room || room.expiresAt <= Date.now()) return { status: 404 };
    const token = join(room);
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
    if (!input || typeof input !== "object") return;
    if (
      "type" in input &&
      input.type === "ready" &&
      "ready" in input &&
      typeof input.ready === "boolean"
    ) {
      if (room.ready === input.ready || !setReady(room, slot, input.ready))
        return;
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
    if (room.mode === "cpu" && room.ready && !room.ended) {
      const connected = this.connected();
      if (!connected[0]) {
        room.ready = false;
        room.cpuStep = 0;
      } else {
        const action = cpuAction(room);
        apply(room, 1, action, now, connected);
        this.save(room);
        this.broadcast(room, action);
        await this.schedule(room);
        return;
      }
      this.save(room);
    }
    await this.schedule(room);
  }
}
