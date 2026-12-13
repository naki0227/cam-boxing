import { token } from "./game";
type Rating = { name: string; points: number; matches: number };
type Waiting = { id: string; account: string; until: number };
export const ladder = "world-league-v1";
export function queue(
  storage: DurableObjectStorage,
  account: string,
  room: string,
) {
  const kv = storage.kv;
  const waiting = kv.get<Waiting>("next");
  if (waiting && waiting.until > Date.now()) {
    if (account === waiting.account) return null;
    kv.delete("next");
    return { room: waiting.id, host: false };
  }
  kv.put("next", { id: room, account, until: Date.now() + 30 * 60 * 1000 });
  return { room, host: true };
}
function ranks(storage: DurableObjectStorage) {
  const sql = storage.sql;
  sql.exec(
    "CREATE TABLE IF NOT EXISTS ratings(account TEXT PRIMARY KEY, name TEXT NOT NULL, points INTEGER NOT NULL, matches INTEGER NOT NULL)",
  );
  sql.exec(
    "CREATE INDEX IF NOT EXISTS leaderboard ON ratings(points DESC, name)",
  );
  return sql;
}
export function board(storage: DurableObjectStorage, account: string) {
  const sql = ranks(storage);
  return {
    top: sql
      .exec<Rating>(
        "SELECT name, points, matches FROM ratings ORDER BY points DESC, name LIMIT 10",
      )
      .toArray(),
    me: sql
      .exec<Rating>(
        "SELECT name, points, matches FROM ratings WHERE account=?",
        account,
      )
      .toArray()[0] ?? { name: "", points: 1000, matches: 0 },
  };
}
export function record(
  storage: DurableObjectStorage,
  id: string,
  accounts: string[],
  winner: number,
) {
  storage.transactionSync(() => {
    const sql = ranks(storage);
    sql.exec("CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY)");
    if (
      !sql.exec("INSERT OR IGNORE INTO results(id) VALUES (?)", id).rowsWritten
    )
      return;
    accounts.forEach((account, i) => {
      const change = winner === -1 ? 0 : winner === i ? 16 : -16;
      sql.exec(
        "INSERT INTO ratings(account,name,points,matches) VALUES(?,?,?,1) ON CONFLICT(account) DO UPDATE SET points=max(0,points+?), matches=matches+1",
        account,
        "BOX-" + token().slice(0, 10),
        1000 + change,
        change,
      );
    });
  });
}
