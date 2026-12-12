import { useEffect, useState } from "react";
import {
  fighters,
  ids,
  finish,
  requirement,
  type Fighter,
  type RecordBook,
} from "./fighters";

const key = "cam-boxing:roster:v1";
function load() {
  const book: RecordBook = { finished: false, wins: [] };
  let selected: Fighter = "kai";
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    if (data?.finished === true && Array.isArray(data.wins)) {
      book.finished = true;
      book.wins = [
        ...new Set<string>(
          data.wins.filter((v: unknown) => typeof v === "string" && v),
        ),
      ].slice(0, 3);
    }
    if (ids.includes(data?.selected) && !requirement(data.selected, book))
      selected = data.selected;
  } catch {
    /* Storage may be unavailable in private browsing. */
  }
  return { book, selected, preview: selected, unlocked: [] as Fighter[] };
}

export function useRoster() {
  const [state, set] = useState(load);
  const { book, selected, preview, unlocked } = state;
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ ...book, selected }));
    } catch {
      /* Continue in memory. */
    }
  }, [book, selected]);
  function result(room: string, reason: string, won: boolean) {
    set((old) => {
      const next = finish(old.book, room, reason, won);
      if (next === old.book) return old;
      return {
        ...old,
        book: next,
        unlocked: ids.filter(
          (id) => requirement(id, old.book) && !requirement(id, next),
        ),
      };
    });
  }
  function reset() {
    set((old) => ({ ...old, preview: old.selected, unlocked: [] }));
  }
  function choose(id: Fighter) {
    set((old) => ({
      ...old,
      preview: id,
      selected: requirement(id, old.book) ? old.selected : id,
    }));
  }
  return { book, selected, preview, unlocked, result, reset, choose };
}

export function Roster({
  roster,
  disabled,
}: {
  roster: ReturnType<typeof useRoster>;
  disabled: boolean;
}) {
  const { selected, preview, book, unlocked, choose } = roster;
  const condition = requirement(preview, book);
  return (
    <section className="roster" aria-label="キャラ選択">
      <div aria-live="polite">
        <b>1P · {selected.toUpperCase()}</b>
        <span>
          {condition
            ? preview.toUpperCase() + " · " + condition
            : unlocked.length
              ? unlocked.join(" ＋ ").toUpperCase() + " 解放！"
              : fighters[selected].title + " ・ キャラ選択"}
        </span>
      </div>
      <div>
        {ids.map((id) => {
          const lock = requirement(id, book);
          const color = "#" + fighters[id].color.toString(16).padStart(6, "0");
          return (
            <button
              key={id}
              className="secondary"
              disabled={disabled}
              aria-label={
                id.toUpperCase() + " " + fighters[id].title + " " + lock
              }
              aria-pressed={id === selected}
              data-preview={id === preview}
              onClick={() => choose(id)}
              style={{
                background:
                  "linear-gradient(125deg," + color + "aa,#100f18 85%)",
              }}
            >
              <img src={"/fighters/" + id + ".webp"} alt="" />
              {lock && <i aria-hidden="true" />}
              <strong>{id.toUpperCase()}</strong>
            </button>
          );
        })}
      </div>
    </section>
  );
}
