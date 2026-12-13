import { goldShop } from "./shop";
import { fighter, token } from "./game";
import { ladder } from "./league";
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
    const ip = request.headers.get("CF-Connecting-IP") ?? "local";
    // Store checks and standings must not consume the room creation budget.
    const bucket = url.pathname.startsWith("/api/gold/")
      ? "gold"
      : url.pathname === "/api/league" && request.method === "GET"
        ? "scores"
        : url.pathname.endsWith("/ws")
          ? "socket"
          : "room";
    const key = ip + ":" + bucket;
    const { success } = await env.ROOM_LIMIT.limit({ key });
    if (!success) {
      return new Response("too many requests", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    }
    if (url.pathname.startsWith("/api/gold/"))
      return goldShop(request, env as Parameters<typeof goldShop>[1]);
    const skin = fighter(url.searchParams.get("fighter"));
    const rooms = ctx.exports.BoxingRoom;
    if (url.pathname === "/api/league") {
      const score = rooms.getByName(ladder);
      const account =
        request.headers
          .get("Cookie")
          ?.match(/(?:^|;\s*)boxing_rank=([a-f0-9]{48})(?:;|$)/)?.[1] ??
        token();
      const headers = {
        "Cache-Control": "private, no-store",
        "Set-Cookie":
          "boxing_rank=" +
          account +
          "; Path=/api/league; HttpOnly; SameSite=Lax; Max-Age=31536000" +
          (url.protocol === "https:" ? "; Secure" : ""),
      };
      if (request.method === "GET")
        return Response.json(await score.scores(account), { headers });
      if (request.method !== "POST") return new Response(null, { status: 405 });
      for (let attempt = 0; attempt < 2; attempt++) {
        const spot = await score.match(account, rooms.newUniqueId().toString());
        if (!spot) return new Response(null, { status: 409 });
        const match = rooms.get(rooms.idFromString(spot.room));
        if (spot.host)
          return Response.json(await match.create("pvp", skin, account), {
            status: 201,
            headers,
          });
        let joined = await match.joinRoom(skin, account);
        // The host may still be opening its socket when two players queue together.
        for (let retry = 0; joined.status === 404 && retry < 5; retry++) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          joined = await match.joinRoom(skin, account);
        }
        if (joined.status === 200)
          return Response.json(joined, { status: 201, headers });
      }
      return new Response(null, { status: 409 });
    }
    if (
      request.method === "POST" &&
      (url.pathname === "/api/rooms" || url.pathname === "/api/cpu/rooms")
    ) {
      const room = rooms.get(rooms.newUniqueId());
      const mode = url.pathname === "/api/rooms" ? "pvp" : "cpu";
      return Response.json(await room.create(mode, skin), {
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
      const result = await room.joinRoom(skin);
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
