export const fighters = {
  kai: {
    title: "紅蓮",
    color: 0xbd1022,
    trim: 0xffb642,
    hair: 0x0b0b15,
    skin: 0xb96943,
    wins: 0,
  },
  ren: {
    title: "氷月",
    color: 0x1552bf,
    trim: 0x78eeff,
    hair: 0xb4d7fa,
    skin: 0xe49870,
    wins: 0,
  },
  oni: {
    title: "鬼火",
    color: 0xe44409,
    trim: 0xffd252,
    hair: 0x391020,
    skin: 0x9e4929,
    wins: 0,
  },
  vex: {
    title: "幻影",
    color: 0x7821cd,
    trim: 0xff6ce7,
    hair: 0x231535,
    skin: 0x713927,
    wins: 1,
  },
  sol: {
    title: "天帝",
    color: 0xd18a16,
    trim: 0xffeb94,
    hair: 0xfff1d6,
    skin: 0x804026,
    wins: 3,
  },
};
export type Fighter = keyof typeof fighters;
export const ids = Object.keys(fighters) as Fighter[];
export type RecordBook = { finished: boolean; wins: string[] };
export function requirement(id: Fighter, book: RecordBook) {
  if (id === "oni" && !book.finished) return "1試合を最後まで戦う";
  const target = fighters[id].wins;
  return book.wins.length < target
    ? "通算" + target + "勝で解放（" + book.wins.length + "/" + target + "）"
    : "";
}
export function finish(
  book: RecordBook,
  room: string,
  reason: string,
  won: boolean,
) {
  if (!room || (reason !== "KO" && reason !== "DECISION")) return book;
  const add = won && book.wins.length < 3 && !book.wins.includes(room);
  if (book.finished && !add) return book;
  return { finished: true, wins: add ? [...book.wins, room] : book.wins };
}
