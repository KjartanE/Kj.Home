import HULD from "./data/huld.json";
import { parsePenPath, type Strokes } from "./pen-path";

/*
 * The bank: Huld's alphabets (ÍB 383 4to, pp. 1–40), each redrawn as pen paths and kept under Huld's own number,
 * name and page. The photographs were only read; every glyph is our drawing. How they were transcribed, and the
 * working files, are in home/.scratch/huld-alphabets/.
 */

/** Rune rows; made-up secret scripts (villuletur); real alphabets of other tongues. */
export type Family = "runes" | "cipher" | "script";

export interface Alphabet {
  /** Huld's number, in its left margin. Numbers repeat in Huld: with `page`, it names the alphabet. */
  no: number;
  name: string;
  /** The name as the scribe wrote it, where that differs. */
  heading?: string;
  /** The manuscript page it is on. */
  page: number;
  family: Family;
  /** The key letters over or under Huld's table, one per column; a column may serve two (`uv`). */
  keys: string[];
  /** A pen path for each key the alphabet writes. */
  glyphs: Record<string, string>;
  /** Keys whose cell holds only „. */
  ditto?: string[];
}

/** The bank, in the book's order. */
// JSON gives each alphabet its own literal type; they are checked when exported from the transcription files.
export const ALPHABETS: readonly Alphabet[] = HULD as unknown as Alphabet[];

/** An alphabet's name in the bank: its page and number, as `30-137`. */
export function idOf(alphabet: Alphabet): string {
  return `${alphabet.page}-${alphabet.no}`;
}

export const FAMILIES: readonly Family[] = ["runes", "cipher", "script"];

export function alphabetWithId(id: string): Alphabet | undefined {
  return ALPHABETS.find((alphabet) => idOf(alphabet) === id);
}

/** The bank's alphabets in `family`, or all of them, in Huld's order. */
export function alphabetsIn(family: Family | "all"): readonly Alphabet[] {
  return family === "all" ? ALPHABETS : ALPHABETS.filter((alphabet) => alphabet.family === family);
}

const parsed = new Map<string, Strokes>();

/** A glyph's strokes, parsed once. */
export function strokesOf(path: string): Strokes {
  let strokes = parsed.get(path);
  if (!strokes) {
    strokes = parsePenPath(path);
    parsed.set(path, strokes);
  }
  return strokes;
}

/** One cell of a spelt message: a glyph for a key, a gap between words, or a letter the alphabet can't write. */
export type Cell =
  { kind: "glyph"; key: string; letter: string } | { kind: "space" } | { kind: "missing"; letter: string };

/**
 * Where a letter the alphabet lacks goes instead, in order of preference: one letter, or two written one after
 * another. Huld's key rows have no accents, and few have c, q, w, x or z.
 */
const STAND_INS: Readonly<Record<string, readonly string[]>> = {
  ð: ["d", "þ"],
  þ: ["th"],
  æ: ["ae"],
  ö: ["ø", "o"],
  ø: ["ö", "o"],
  œ: ["ø", "ö", "oe"],
  c: ["k", "s"],
  q: ["k"],
  w: ["v", "u"],
  v: ["u", "w"],
  u: ["v"],
  x: ["ks"],
  z: ["s"],
  j: ["i"],
  y: ["i"]
};

/** The key that writes each letter, where `alphabet` has a glyph for it. */
function keysFor(alphabet: Alphabet): Map<string, string> {
  const written = new Map<string, string>();
  for (const key of alphabet.keys) {
    if (!alphabet.glyphs[key]) continue;
    for (const letter of key) if (!written.has(letter)) written.set(letter, key);
  }
  return written;
}

/** `text` spelt in `alphabet`: lower-cased, accents and lacking letters folded, anything else left out. */
export function spell(alphabet: Alphabet, text: string): Cell[] {
  const written = keysFor(alphabet);
  const cells: Cell[] = [];
  const write = (letter: string): boolean => {
    const key = written.get(letter);
    if (key) cells.push({ kind: "glyph", key, letter });
    return Boolean(key);
  };
  // A letter written as two, þ as t h: each glyph keeps its own letter, so the key under it reads true.
  const writeAll = (letters: string): boolean => {
    if (![...letters].every((letter) => written.has(letter))) return false;
    for (const letter of letters) cells.push({ kind: "glyph", key: written.get(letter) as string, letter });
    return true;
  };
  for (const raw of text.normalize("NFC").toLowerCase()) {
    if (/\s/.test(raw)) {
      if (cells.length > 0 && cells[cells.length - 1].kind !== "space") cells.push({ kind: "space" });
      continue;
    }
    if (write(raw)) continue;
    const plain = raw.normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (plain !== raw && write(plain)) continue;
    if (!/\p{L}/u.test(raw)) continue;
    const insteads = STAND_INS[raw] ?? STAND_INS[plain] ?? [];
    if (insteads.some((instead) => (instead.length === 1 ? write(instead) : writeAll(instead)))) continue;
    cells.push({ kind: "missing", letter: raw });
  }
  while (cells.length > 0 && cells[cells.length - 1].kind === "space") cells.pop();
  return cells;
}
