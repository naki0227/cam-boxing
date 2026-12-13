import { ids, type Fighter } from "../src/fighters";
export function fighter(value: string | null): Fighter {
  return ids.find((id) => id === value) ?? "kai";
}
export function emptyStrike() {
  return {
    seq: 0,
    move: "neutral",
    hit: false,
    damage: 0,
    combo: 0,
    jabs: 0,
    counter: false,
    special: false,
  };
}
export type Mode = "pvp" | "cpu";
export type Slot = 0 | 1;
type Player = {
  fighter: Fighter;
  account: string;
  stamina: number;
  strike: ReturnType<typeof emptyStrike>;
  lastHit: number;
  combo: number;
  jabs: number;
  token: string;
  hp: number;
  stance: string;
  lastPunch: number | null;
};

export type Room = {
  id: string;
  mode: Mode;
  players: [Player, Player | null];
  ready: boolean;
  ranked: boolean;
  started: boolean;
  elapsed: number;
  lastTick: number | null;
  winner: number;
  reason: string;
  ended: boolean;
  cpuStep: number;
  expiresAt: number;
};

const defensive = new Set([
  "guard",
  "duck",
  "weave_left",
  "weave_right",
  "step_left",
  "step_right",
]);
const cpuPattern = [
  "neutral",
  "guard",
  "neutral",
  "left_punch",
  "neutral",
  "guard",
  "neutral",
  "right_punch",
  "neutral",
  "duck",
  "neutral",
  "left_hook",
  "neutral",
  "step_right",
  "neutral",
  "right_upper",
];

export const ROOM_TTL = 30 * 60 * 1000;
export const CPU_INTERVAL = 750;

export function token(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function player(value: string, id: Fighter, account = ""): Player {
  return {
    fighter: id,
    account,
    stamina: 100,
    strike: emptyStrike(),
    lastHit: 0,
    combo: 0,
    jabs: 0,
    token: value,
    hp: 100,
    stance: "neutral",
    lastPunch: null,
  };
}

export function createRoom(
  id: string,
  mode: Mode,
  now: number,
  skin: Fighter = "kai",
  account = "",
): Room {
  const rivals = ids.filter((id) => id !== skin);
  return {
    id,
    mode,
    players: [
      player(token(), skin, account),
      mode === "cpu"
        ? player("", rivals[Math.floor(Math.random() * rivals.length)])
        : null,
    ],
    ranked: !!account,
    started: false,
    elapsed: 0,
    lastTick: null,
    winner: -1,
    reason: "",
    ready: false,
    ended: false,
    cpuStep: 0,
    expiresAt: now + ROOM_TTL,
  };
}

export function join(
  room: Room,
  skin: Fighter = "ren",
  account = "",
): string | null {
  if (
    room.players[1] ||
    room.ranked !== !!account ||
    (account && room.players[0].account === account)
  )
    return null;
  const value = token();
  room.players[1] = player(value, skin, account);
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
  if (
    !/^(left|right)_(punch|hook|upper)$/.test(action) ||
    !other ||
    (!connected[otherSlot] && room.mode !== "cpu") ||
    p.stamina < 12 ||
    (p.lastPunch !== null && now - p.lastPunch < 225)
  )
    return false;
  if (p.lastPunch === null || now - p.lastPunch > 720) p.jabs = 0;
  p.stamina -= 12;
  p.lastPunch = now;
  p.stance = action;
  const strike = { ...emptyStrike(), seq: p.strike.seq + 1, move: action };
  p.strike = strike;
  if (action === "left_punch") p.jabs = Math.min(2, p.jabs + 1);
  else {
    strike.special = p.jabs === 2;
    p.jabs = 0;
  }
  strike.jabs = p.jabs;
  const lateral =
    other.stance.startsWith("step_") || other.stance.startsWith("weave_");
  if (
    other.stance !== "guard" &&
    (other.stance !== "duck" || action.endsWith("upper")) &&
    (!lateral || action.endsWith("hook"))
  ) {
    strike.hit = true;
    strike.counter =
      other.lastPunch !== null &&
      now - other.lastPunch < 350 &&
      !other.strike.hit;
    strike.damage = Math.min(
      other.hp,
      (strike.special ? 26 : 10) + (strike.counter ? 4 : 0),
    );
    if (now - p.lastHit > 1000) p.combo = 0;
    p.lastHit = now;
    strike.combo = ++p.combo;
    other.combo = 0;
    other.hp -= strike.damage;
    if (!other.hp) finish(room, slot, "KO");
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

export function finish(room: Room, winner: number, reason: string) {
  if (room.ended) return;
  room.ended = true;
  room.winner = winner;
  room.reason = reason;
}
// Derive elapsed time from the clock, even when an alarm arrives late.
export function advance(room: Room, now: number) {
  if (room.lastTick === null || room.ended) return;
  const before = room.elapsed;
  room.elapsed = Math.min(90000, before + Math.max(0, now - room.lastTick));
  room.lastTick = now;
  const ticks = Math.floor(room.elapsed / 250) - Math.floor(before / 250);
  for (const p of room.players)
    if (p) {
      p.stamina = Math.min(100, p.stamina + ticks * 4);
      if (
        room.elapsed < 90000 &&
        Math.floor(room.elapsed / 30000) !== Math.floor(before / 30000)
      ) {
        p.jabs = p.combo = 0;
        p.stamina = 100;
        p.strike.jabs = 0;
      }
    }
  if (room.elapsed >= 90000) {
    const delta = room.players[0].hp - room.players[1]!.hp;
    finish(room, delta === 0 ? -1 : delta > 0 ? 0 : 1, "DECISION");
  }
}
export function snapshot(
  room: Room,
  you: Slot,
  connected: [boolean, boolean],
  event: string,
) {
  return {
    type: "state",
    ranked: room.ranked,
    reason: room.reason,
    round: Math.min(3, 1 + Math.floor(room.elapsed / 30000)),
    seconds:
      room.elapsed >= 90000
        ? 0
        : 30 - Math.floor((room.elapsed % 30000) / 1000),
    fighters: room.players.map((p) => p?.fighter ?? ""),
    stamina: room.players.map((p) => p?.stamina ?? 0),
    strikes: room.players.map((p) => p?.strike ?? emptyStrike()),
    you,
    hp: room.players.map((p) => p?.hp ?? 0),
    stances: room.players.map((p) => p?.stance ?? ""),
    ready: connected[0] && (room.mode === "cpu" ? room.ready : connected[1]),
    ended: room.ended,
    winner: room.winner,
    event,
    mode: room.mode,
  };
}
