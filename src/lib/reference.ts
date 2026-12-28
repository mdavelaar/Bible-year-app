import { BOOK_BY_ID, bookIdFromAlias, booksFor, type Testament } from "./canon";

export type VersePart = "a" | "b";

export type RefPoint = {
  bookId: string;
  chapter: number;
  verse: number | null;
  part: VersePart | null;
  wholeBook: boolean;
};

export type ParsedReading = {
  source: string;
  start: RefPoint;
  end: RefPoint;
  label: string;
  query: string;
};

const BOOK_PREFIXES = (() => {
  const names = new Set<string>();
  for (const book of [...booksFor("ot"), ...booksFor("nt")]) {
    names.add(book.name.toUpperCase());
  }
  const extras = [
    "GENESIS", "EX.", "EX", "EXODUS", "LEV.", "LEV", "LEVITICUS", "NUM.", "NUM", "NUMBERS",
    "DEUT.", "DEUT", "JOSHUA", "JUDG.", "JUDG", "JUDGES", "RUTH", "1 SAMUEL", "2 SAMUEL",
    "1 KINGS", "2 KINGS", "1 CHRON.", "1 CHRON", "2 CHRON.", "2 CHRON", "EZRA", "NEHEMIAH",
    "ESTHER", "JOB", "PS.", "PS", "PSALMS", "PROV.", "PROV", "PROVERBS", "ECCL.", "ECCL",
    "SONG", "ISA.", "ISA", "ISAIAH", "JER.", "JER", "JEREMIAH", "LAM.", "LAM", "LAMENTATIONS",
    "EZEK.", "EZEK", "EZEKIEL", "DANIEL", "HOSEA", "JOEL", "AMOS", "OBAD.", "OBAD", "JONAH",
    "MICAH", "NAH.", "NAH", "NAHUM", "HABAKKUK", "ZEPH.", "ZEPH", "ZEPHANIAH", "HAG.", "HAG",
    "ZECHARIAH", "MALACHI", "MATTHEW", "MARK", "LUKE", "JOHN", "ACTS", "ROMANS", "1 COR.",
    "1 COR", "2 COR.", "2 COR", "GAL.", "GAL", "GALATIANS", "EPHESIANS", "PHILIPPIANS",
    "COLOSSIANS", "1 THESS.", "1 THESS", "2 THESS.", "2 THESS", "1 TIM.", "1 TIM",
    "1 TIMOTHY", "2 TIMOTHY", "TITUS", "PHILEMON", "HEB.", "HEB", "HEBREWS", "JAMES",
    "1 PETER", "2 PETER", "1 JOHN", "2 JOHN", "3 JOHN", "JUDE", "REVELATION",
  ];
  for (const extra of extras) names.add(extra.toUpperCase());
  return [...names].sort((a, b) => b.length - a.length);
})();

function clean(text: string): string {
  return text.replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
}

function matchBookPrefix(text: string): { bookId: string; rest: string } | null {
  const upper = text.toUpperCase();
  for (const prefix of BOOK_PREFIXES) {
    if (upper === prefix || upper.startsWith(prefix + " ") || upper.startsWith(prefix + ".") || (prefix.endsWith(".") && upper.startsWith(prefix))) {
      const bookId = bookIdFromAlias(prefix);
      if (!bookId) continue;
      let rest = text.slice(prefix.length).trim();
      if (rest.startsWith(".")) rest = rest.slice(1).trim();
      return { bookId, rest };
    }
  }
  return null;
}

function parseSide(
  raw: string,
  fallbackBookId: string,
  role: "start" | "end",
  startHadVerse: boolean,
): RefPoint {
  const text = clean(raw);
  const named = matchBookPrefix(text);
  const bookId = named?.bookId ?? fallbackBookId;
  const rest = named ? named.rest : text;
  const book = BOOK_BY_ID.get(bookId);
  if (!book) throw new Error(`Unknown book in "${raw}"`);

  if (rest === "") {
    if (!named) throw new Error(`Missing reference in "${raw}"`);
    return {
      bookId,
      chapter: role === "start" ? 1 : book.chapters.length,
      verse: null,
      part: null,
      wholeBook: true,
    };
  }

  const verseMatch = rest.match(/^(\d+):(\d+)([ab])?$/i);
  if (verseMatch) {
    return {
      bookId,
      chapter: Number(verseMatch[1]),
      verse: Number(verseMatch[2]),
      part: (verseMatch[3]?.toLowerCase() as VersePart | undefined) ?? null,
      wholeBook: false,
    };
  }

  const chapterMatch = rest.match(/^(\d+)$/);
  if (chapterMatch) {
    const value = Number(chapterMatch[1]);
    if (role === "end" && startHadVerse && !named) {
      return { bookId, chapter: -1, verse: value, part: null, wholeBook: false };
    }
    return { bookId, chapter: value, verse: null, part: null, wholeBook: false };
  }

  const endVersePart = rest.match(/^(\d+)([ab])$/i);
  if (endVersePart && role === "end" && startHadVerse && !named) {
    return {
      bookId,
      chapter: -1,
      verse: Number(endVersePart[1]),
      part: endVersePart[2].toLowerCase() as VersePart,
      wholeBook: false,
    };
  }

  throw new Error(`Could not parse "${raw}"`);
}

function formatPoint(point: RefPoint, withBook: boolean): string {
  const book = BOOK_BY_ID.get(point.bookId);
  if (!book) return "";
  if (point.wholeBook && book.chapters.length === 1) {
    return book.name;
  }
  const name = withBook ? (book.id === "PSA" ? "Psalm" : book.name) : "";
  const chapter = String(point.chapter);
  const verse = point.verse === null ? "" : `:${point.verse}${point.part ?? ""}`;
  const body = `${chapter}${verse}`;
  return name ? `${name} ${body}` : body;
}

export function formatReading(start: RefPoint, end: RefPoint): { label: string; query: string } {
  const startBook = BOOK_BY_ID.get(start.bookId)!;
  const endBook = BOOK_BY_ID.get(end.bookId)!;
  const sameBook = start.bookId === end.bookId;
  const wholeSingle =
    sameBook &&
    startBook.chapters.length === 1 &&
    start.chapter === 1 &&
    end.chapter === 1 &&
    start.verse === null &&
    end.verse === null;

  let label: string;
  if (wholeSingle) {
    label = startBook.name;
  } else if (sameBook && start.chapter === end.chapter && start.verse === null && end.verse === null) {
    const name = start.bookId === "PSA" ? "Psalm" : startBook.name;
    label = `${name} ${start.chapter}`;
  } else if (sameBook && start.verse === null && end.verse === null) {
    label = `${startBook.name} ${start.chapter}–${end.chapter}`;
  } else if (sameBook && start.chapter === end.chapter) {
    const left = `${start.chapter}:${start.verse ?? 1}${start.part ?? ""}`;
    const right = `${end.verse ?? ""}${end.part ?? ""}`;
    const name = start.bookId === "PSA" ? "Psalm" : startBook.name;
    label = `${name} ${left}–${right}`;
  } else if (sameBook) {
    const name = startBook.name;
    const left = start.verse === null ? `${start.chapter}` : `${start.chapter}:${start.verse}${start.part ?? ""}`;
    const right = end.verse === null ? `${end.chapter}` : `${end.chapter}:${end.verse}${end.part ?? ""}`;
    label = `${name} ${left}–${right}`;
  } else {
    const leftWhole = start.wholeBook && startBook.chapters.length === 1;
    const rightWhole = end.wholeBook && endBook.chapters.length === 1;
    const left = leftWhole ? startBook.name : formatPoint(start, true);
    const right = rightWhole ? endBook.name : formatPoint(end, true);
    label = `${left}–${right}`;
  }

  const query = label.replace(/–/g, "-");
  return { label, query };
}

export function parseReading(source: string, currentBook: string, testament: Testament): ParsedReading {
  const currentId = bookIdFromAlias(currentBook);
  if (!currentId) throw new Error(`Unknown heading ${currentBook}`);
  const current = BOOK_BY_ID.get(currentId)!;
  if (current.testament !== testament) {
    throw new Error(`${currentBook} is not in the ${testament} track`);
  }

  const text = clean(source);
  const parts = text.split("-").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 2) {
    throw new Error(`Could not split "${source}"`);
  }

  const startNamed = matchBookPrefix(parts[0]);
  const start = parseSide(parts[0], currentId, "start", false);
  if (start.wholeBook && parts.length === 1) {
    const end: RefPoint = { ...start };
    const formatted = formatReading(start, end);
    return { source, start, end, ...formatted };
  }

  if (parts.length === 1) {
    const end: RefPoint = {
      ...start,
      chapter: start.verse === null ? start.chapter : start.chapter,
      verse: start.verse,
      wholeBook: false,
    };
    // A bare chapter or chapter:verse with no range is a single chapter or a single starting point.
    // The printed plan uses a bare chapter for the whole chapter.
    const formatted = formatReading(
      { ...start, verse: null, part: null },
      { ...start, verse: null, part: null, wholeBook: false },
    );
    if (start.verse !== null) {
      throw new Error(`Unexpected single verse reference "${source}"`);
    }
    return { source, start: { ...start, verse: null }, end: { ...end, verse: null }, ...formatted };
  }

  const startHadVerse = start.verse !== null;
  const end = parseSide(parts[1], start.bookId, "end", startHadVerse);
  if (end.chapter === -1) {
    end.chapter = start.chapter;
    end.bookId = start.bookId;
  }
  if (end.wholeBook) {
    const book = BOOK_BY_ID.get(end.bookId)!;
    end.chapter = book.chapters.length;
    end.verse = null;
  }

  // A range that starts at a chapter and ends at a verse in a later chapter, e.g. 116–119:48.
  const formatted = formatReading(start, end);
  void startNamed;
  return { source, start, end, ...formatted };
}

/** Whole-verse query for ESV. Partial verses such as 16a open the whole verse. */
export function esvPassageQuery(query: string): string {
  return query.replace(/(\d)[ab]\b/gi, "$1");
}

/**
 * ESV.org claims /verses/* for the ESV Bible iPhone app. The same URL shows
 * the passage in the browser when the app does not open.
 */
export function readingEsvUrl(query: string): string {
  return `https://www.esv.org/verses/${encodeURIComponent(esvPassageQuery(query))}/`;
}
