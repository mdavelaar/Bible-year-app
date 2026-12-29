import { CANON, type CanonBook } from "./canon";
import type { PlanEntry, PlanReading } from "./plan";
import type { Checks } from "./progress-store";

export type BookProgress = {
  id: string;
  name: string;
  short: string;
  label: string;
  testament: "ot" | "nt";
  read: number;
  total: number;
  complete: boolean;
};

const BOOK_LABELS: Record<string, string> = {
  SNG: "Song of Sol.",
  "1TH": "1 Thess.",
  "2TH": "2 Thess.",
};

export function bookDisplayName(book: { id: string; name: string }): string {
  return BOOK_LABELS[book.id] ?? book.name;
}

export function isLongBookLabel(label: string): boolean {
  return label.length >= 11;
}

type ChapterMark = {
  lastVerse: number;
  whole: boolean;
  parts: Set<"a" | "b">;
};

function emptyChecks(): { ot: boolean; nt: boolean } {
  return { ot: false, nt: false };
}

function markChapter(
  marks: Map<string, ChapterMark>,
  book: CanonBook,
  chapter: number,
  fromVerse: number,
  toVerse: number,
  startPart: "a" | "b" | null,
  endPart: "a" | "b" | null,
) {
  const key = `${book.id}:${chapter}`;
  const verseCount = book.chapters[chapter - 1] ?? 0;
  const current = marks.get(key) ?? { lastVerse: 0, whole: false, parts: new Set<"a" | "b">() };
  const coversWholeStart = fromVerse <= 1 && startPart !== "b";
  const coversWholeEnd = toVerse >= verseCount && endPart !== "a";
  if (coversWholeStart && coversWholeEnd) {
    current.whole = true;
    current.lastVerse = verseCount;
  } else if (toVerse > current.lastVerse) {
    current.lastVerse = toVerse;
    current.parts = new Set(endPart ? [endPart] : []);
  } else if (toVerse === current.lastVerse && endPart) {
    current.parts.add(endPart);
  } else if (toVerse === current.lastVerse && !endPart) {
    current.parts = new Set();
    current.whole = toVerse >= verseCount;
  }
  if (current.lastVerse >= verseCount && (current.parts.size === 0 || (current.parts.has("a") && current.parts.has("b")))) {
    current.whole = true;
  }
  marks.set(key, current);
}

function applyReading(marks: Map<string, ChapterMark>, reading: PlanReading) {
  const startIndex = CANON.findIndex((book) => book.id === reading.start.bookId);
  const endIndex = CANON.findIndex((book) => book.id === reading.end.bookId);
  if (startIndex < 0 || endIndex < 0) return;
  for (let index = startIndex; index <= endIndex; index += 1) {
    const book = CANON[index];
    if (!book) continue;
    const firstChapter = index === startIndex ? reading.start.chapter : 1;
    const lastChapter = index === endIndex ? reading.end.chapter : book.chapters.length;
    for (let chapter = firstChapter; chapter <= lastChapter; chapter += 1) {
      const verseCount = book.chapters[chapter - 1] ?? 0;
      const fromVerse =
        index === startIndex && chapter === reading.start.chapter && reading.start.verse !== null
          ? reading.start.verse
          : 1;
      const toVerse =
        index === endIndex && chapter === reading.end.chapter && reading.end.verse !== null
          ? reading.end.verse
          : verseCount;
      const startPart =
        index === startIndex && chapter === reading.start.chapter ? reading.start.part : null;
      const endPart =
        index === endIndex && chapter === reading.end.chapter ? reading.end.part : null;
      markChapter(marks, book, chapter, fromVerse, toVerse, startPart, endPart);
    }
  }
}

export function bookProgress(entries: PlanEntry[], checks: Checks): BookProgress[] {
  const marks = new Map<string, ChapterMark>();
  for (const entry of entries) {
    const state = checks[entry.id] ?? emptyChecks();
    if (state.ot) applyReading(marks, entry.ot);
    if (state.nt) applyReading(marks, entry.nt);
  }

  return CANON.map((book) => {
    let read = 0;
    book.chapters.forEach((_, index) => {
      const mark = marks.get(`${book.id}:${index + 1}`);
      if (mark?.whole) read += 1;
    });
    return {
      id: book.id,
      name: book.name,
      short: book.short,
      label: bookDisplayName(book),
      testament: book.testament,
      read,
      total: book.chapters.length,
      complete: read === book.chapters.length,
    };
  });
}
