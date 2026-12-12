export { BoxingRoom } from "./room";

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) {
      return new Response("origin denied", { status: 403 });
    }
    if (url.pathname === "/api/health" && request.method === "GET") {
      return new Response(null, { status: 204 });
    }
    const key = request.headers.get("CF-Connecting-IP") ?? "local";
    const { success } = await env.ROOM_LIMIT.limit({ key });
    if (!success) {
      return new Response("too many requests", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    }
    const rooms = ctx.exports.BoxingRoom;
    if (
      request.method === "POST" &&
      (url.pathname === "/api/rooms" || url.pathname === "/api/cpu/rooms")
    ) {
      const room = rooms.get(rooms.newUniqueId());
      const mode = url.pathname === "/api/rooms" ? "pvp" : "cpu";
      return Response.json(await room.create(mode), {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      });
    }
    const match = /^\/api\/rooms\/([a-f0-9]{64})\/(join|ws)$/.exec(
      url.pathname,
    );
    if (!match) return new Response("not found", { status: 404 });
    const room = rooms.get(rooms.idFromString(match[1]));
    if (match[2] === "join" && request.method === "POST") {
      const result = await room.joinRoom();
      if (result.status !== 200) {
        return new Response(
          result.status === 409 ? "room is full" : "room not found",
          { status: result.status },
        );
      }
      return Response.json(
        { roomId: result.roomId, token: result.token },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (match[2] === "ws" && request.method === "GET") {
      return room.fetch(request);
    }
    return new Response("not found", { status: 404 });
  },
};
