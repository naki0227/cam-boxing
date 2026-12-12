export type Mode = "pvp" | "cpu";
export type Slot = 0 | 1;
type Player = { token: string; hp: number; stance: string; lastPunch: number | null };

export type Room = {
  id: string;
  mode: Mode;
  players: [Player, Player | null];
  ready: boolean;
  ended: boolean;
  cpuStep: number;
  expiresAt: number;
};

const defensive = new Set(["guard", "duck", "weave_left", "weave_right"]);
const cpuPattern = [
  "neutral",
  "guard",
  "neutral",
  "left_punch",
  "neutral",
  "guard",
  "neutral",
  "right_punch",
];

export const ROOM_TTL = 30 * 60 * 1000;
export const CPU_INTERVAL = 750;

export function token(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function player(value: string): Player {
  return { token: value, hp: 100, stance: "neutral", lastPunch: null };
}

export function createRoom(id: string, mode: Mode, now: number): Room {
  return {
    id,
    mode,
    players: [player(token()), mode === "cpu" ? player("") : null],
    ready: false,
    ended: false,
    cpuStep: 0,
    expiresAt: now + ROOM_TTL,
  };
}

export function join(room: Room): string | null {
  if (room.players[1]) return null;
  const value = token();
  room.players[1] = player(value);
  return value;
}

export function authenticate(room: Room, value: string): Slot | null {
  if (!/^[a-f0-9]{48}$/.test(value)) return null;
  for (const slot of [0, 1] as const) {
    const expected = room.players[slot]?.token;
    if (!expected) continue;
    let difference = 0;
    for (let i = 0; i < expected.length; i++) {
      difference |= expected.charCodeAt(i) ^ value.charCodeAt(i);
    }
    if (difference === 0) return slot;
  }
  return null;
}

export function apply(
  room: Room,
  slot: Slot,
  action: string,
  now: number,
  connected: [boolean, boolean],
): boolean {
  const p = room.players[slot];
  const otherSlot = slot === 0 ? 1 : 0;
  const other = room.players[otherSlot];
  if (
    room.ended ||
    (room.mode === "cpu" && !room.ready) ||
    !p ||
    (!connected[slot] && !(room.mode === "cpu" && slot === 1))
  )
    return false;
  if (action === "neutral" || defensive.has(action)) {
    if (p.stance === action) return false;
    p.stance = action;
    return true;
  }
  if (action !== "left_punch" && action !== "right_punch") return false;
  if (
    !other ||
    (!connected[otherSlot] && !(room.mode === "cpu" && slot === 0)) ||
    (p.lastPunch !== null && now - p.lastPunch < 450)
  )
    return false;
  p.lastPunch = now;
  p.stance = action;
  if (!defensive.has(other.stance)) {
    other.hp = Math.max(0, other.hp - 10);
    room.ended = other.hp === 0;
  }
  return true;
}

export function setReady(room: Room, slot: Slot, ready: boolean): boolean {
  if (room.mode !== "cpu" || slot !== 0 || room.ended) return false;
  room.ready = ready;
  if (!ready) {
    room.cpuStep = 0;
    for (const p of room.players) if (p) p.stance = "neutral";
  }
  return true;
}

export function cpuAction(room: Room): string {
  const action = cpuPattern[room.cpuStep % cpuPattern.length];
  room.cpuStep++;
  return action;
}

export function snapshot(
  room: Room,
  you: Slot,
  connected: [boolean, boolean],
  event: string,
) {
  return {
    type: "state",
    you,
    hp: room.players.map((p) => p?.hp ?? 0),
    stances: room.players.map((p) => p?.stance ?? ""),
    ready:
      connected[0] &&
      (room.mode === "cpu" ? room.ready : connected[1]),
    ended: room.ended,
    winner: room.ended ? (room.players[0].hp > 0 ? 0 : 1) : -1,
    event,
    mode: room.mode,
  };
}
