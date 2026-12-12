import { it, expect } from "vitest";
import { finish, ids, requirement, type RecordBook } from "./fighters";
const start: RecordBook = { finished: false, wins: [] };
const available = (book: RecordBook) =>
  ids.filter((id) => !requirement(id, book));
it("requires a completed bout even when an opponent forfeits", () => {
  expect(available(start)).toEqual(["kai", "ren"]);
  expect(finish(start, "a", "FORFEIT", true)).toBe(start);
  expect(available(finish(start, "a", "DECISION", false))).toEqual([
    "kai",
    "ren",
    "oni",
  ]);
});
it("unlocks both rewards on a first win and counts each winning room once", () => {
  const first = finish(start, "a", "KO", true);
  expect(available(first)).toEqual(["kai", "ren", "oni", "vex"]);
  const second = finish(first, "b", "DECISION", true);
  expect(finish(second, "a", "KO", true)).toBe(second);
  expect(requirement("sol", second)).toContain("2/3");
  expect(available(finish(second, "c", "KO", true))).toEqual(ids);
});
