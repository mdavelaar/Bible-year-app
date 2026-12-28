import { BOOK_BY_ID, bookIdFromAlias } from "./canon";
import { PLAN_SOURCE } from "./plan-source";
import { parseReading, type ParsedReading } from "./reference";

export const PLAN_YEAR = 2027;

export type Track = "ot" | "nt";

export type PlanReading = ParsedReading & {
  track: Track;
};

export type PlanEntry = {
  id: string;
  kind: "day" | "weekend";
  startDate: string;
  endDate: string;
  dates: string[];
  month: number;
  label: string;
  ot: PlanReading;
  nt: PlanReading;
};

export type PlanIssue = {
  level: "error" | "note";
  message: string;
};

function iso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function weekdayUtc(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function formatEntryLabel(
  kind: "day" | "weekend",
  startDate: string,
  endDate: string,
  includeYear = false,
): string {
  const start = new Date(`${startDate}T12:00:00Z`);
  const end = new Date(`${endDate}T12:00:00Z`);
  const month = start.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const year = includeYear ? `, ${start.getUTCFullYear()}` : "";
  if (kind === "day") {
    const weekday = start.toLocaleString("en-US", { weekday: "long", timeZone: "UTC" });
    return `${weekday}, ${month} ${start.getUTCDate()}${year}`;
  }
  const endMonth = end.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const endYear = includeYear ? `, ${end.getUTCFullYear()}` : "";
  if (start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear()) {
    return `Weekend, ${month} ${start.getUTCDate()}–${end.getUTCDate()}${year}`;
  }
  return `Weekend, ${month} ${start.getUTCDate()}${year}–${endMonth} ${end.getUTCDate()}${endYear}`;
}

export function buildPlan(): { entries: PlanEntry[]; issues: PlanIssue[] } {
  const issues: PlanIssue[] = [];
  const entries: PlanEntry[] = [];
  const covered = new Map<string, string>();

  for (const month of PLAN_SOURCE) {
    let otBook = month.otBook;
    let ntBook = month.ntBook;
    const monthLimit = daysInMonth(PLAN_YEAR, month.month);
    let nextDay = 1;

    // August begins on Sunday; July 31–August 1 is listed under July.
    if (month.month === 8) nextDay = 2;

    for (const row of month.rows) {
      if (row.otBook) otBook = row.otBook;
      if (row.ntBook) ntBook = row.ntBook;

      let dates: string[] = [];
      let kind: "day" | "weekend" = "day";

      if (row.day === "WE") {
        kind = "weekend";
        while (nextDay <= monthLimit + 1) {
          const probeMonth = nextDay <= monthLimit ? month.month : month.month + 1;
          const probeDay = nextDay <= monthLimit ? nextDay : 1;
          if (probeMonth > 12) break;
          const dow = weekdayUtc(PLAN_YEAR, probeMonth, probeDay);
          if (dow === 6) break;
          nextDay += 1;
        }
        const satMonth = nextDay <= monthLimit ? month.month : month.month + 1;
        const satDay = nextDay <= monthLimit ? nextDay : nextDay - monthLimit;
        if (satMonth > 12 || weekdayUtc(PLAN_YEAR, satMonth, satDay) !== 6) {
          issues.push({
            level: "error",
            message: `${month.name}: weekend row has no Saturday left to assign (${row.ot} / ${row.nt}).`,
          });
          continue;
        }
        const sun = new Date(Date.UTC(PLAN_YEAR, satMonth - 1, satDay + 1));
        dates = [
          iso(PLAN_YEAR, satMonth, satDay),
          iso(sun.getUTCFullYear(), sun.getUTCMonth() + 1, sun.getUTCDate()),
        ];
        nextDay = satDay + 2;
        if (satMonth !== month.month) nextDay = monthLimit + 1;
      } else {
        if (row.day !== nextDay && !(month.month === 8 && row.day === 2 && nextDay === 2)) {
          // Allow the printed day number to lead; still record a mismatch.
          if (row.day !== nextDay) {
            issues.push({
              level: "error",
              message: `${month.name}: printed day ${row.day} does not match the next open date ${nextDay}.`,
            });
          }
        }
        if (row.day < 1 || row.day > monthLimit) {
          issues.push({
            level: "error",
            message: `${month.name} ${row.day} is outside the month.`,
          });
          continue;
        }
        const dow = weekdayUtc(PLAN_YEAR, month.month, row.day);
        if (dow === 0 || dow === 6) {
          issues.push({
            level: "error",
            message: `${month.name} ${row.day} is a weekend but is printed as a weekday row.`,
          });
        }
        dates = [iso(PLAN_YEAR, month.month, row.day)];
        nextDay = row.day + 1;
      }

      for (const date of dates) {
        if (covered.has(date)) {
          issues.push({
            level: "error",
            message: `${date} is assigned more than once (${covered.get(date)} and ${month.name}).`,
          });
        }
        covered.set(date, `${month.name} ${row.day}`);
      }

      let ot: PlanReading;
      let nt: PlanReading;
      try {
        ot = { ...parseReading(row.ot, otBook, "ot"), track: "ot" };
        nt = { ...parseReading(row.nt, ntBook, "nt"), track: "nt" };
      } catch (error) {
        issues.push({
          level: "error",
          message: `${month.name} ${row.day}: ${error instanceof Error ? error.message : String(error)}`,
        });
        continue;
      }

      const startDate = dates[0];
      const endDate = dates[dates.length - 1];
      entries.push({
        id: startDate,
        kind,
        startDate,
        endDate,
        dates,
        month: month.month,
        label: formatEntryLabel(kind, startDate, endDate),
        ot,
        nt,
      });
    }
  }

  for (let month = 1; month <= 12; month += 1) {
    for (let day = 1; day <= daysInMonth(PLAN_YEAR, month); day += 1) {
      const date = iso(PLAN_YEAR, month, day);
      if (!covered.has(date)) {
        issues.push({ level: "error", message: `${date} is not covered by the plan.` });
      }
    }
  }

  issues.push(...checkTrack(entries, "ot"));
  issues.push(...checkTrack(entries, "nt"));
  return { entries, issues };
}

type Atom = {
  bookId: string;
  chapter: number;
  verse: number;
  part: "a" | "b" | null;
};

function expandReading(reading: PlanReading): Atom[] {
  const atoms: Atom[] = [];
  const startBook = BOOK_BY_ID.get(reading.start.bookId);
  const endBook = BOOK_BY_ID.get(reading.end.bookId);
  if (!startBook || !endBook) return atoms;

  const startIndex = startBook.index;
  const endIndex = endBook.index;
  for (let index = startIndex; index <= endIndex; index += 1) {
    const book = [...BOOK_BY_ID.values()].find((item) => item.index === index);
    if (!book) continue;
    const firstChapter = index === startIndex ? reading.start.chapter : 1;
    const lastChapter = index === endIndex ? reading.end.chapter : book.chapters.length;
    for (let chapter = firstChapter; chapter <= lastChapter; chapter += 1) {
      const verseCount = book.chapters[chapter - 1];
      if (!verseCount) continue;
      const firstVerse =
        index === startIndex && chapter === reading.start.chapter && reading.start.verse !== null
          ? reading.start.verse
          : 1;
      const lastVerse =
        index === endIndex && chapter === reading.end.chapter && reading.end.verse !== null
          ? reading.end.verse
          : verseCount;
      for (let verse = firstVerse; verse <= lastVerse; verse += 1) {
        const startPart =
          index === startIndex &&
          chapter === reading.start.chapter &&
          verse === reading.start.verse
            ? reading.start.part
            : null;
        const endPart =
          index === endIndex && chapter === reading.end.chapter && verse === reading.end.verse
            ? reading.end.part
            : null;
        if (startPart === "b") {
          atoms.push({ bookId: book.id, chapter, verse, part: "b" });
        } else if (endPart === "a") {
          atoms.push({ bookId: book.id, chapter, verse, part: "a" });
        } else {
          atoms.push({ bookId: book.id, chapter, verse, part: null });
        }
      }
    }
  }
  return atoms;
}

function atomKey(atom: Atom): string {
  return `${atom.bookId} ${atom.chapter}:${atom.verse}${atom.part ?? ""}`;
}

function checkTrack(entries: PlanEntry[], track: Track): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const seen = new Map<string, string>();
  const sequence: Atom[] = [];

  for (const entry of entries) {
    const reading = track === "ot" ? entry.ot : entry.nt;
    const atoms = expandReading(reading);
    if (atoms.length === 0) {
      issues.push({
        level: "error",
        message: `${entry.startDate} ${track.toUpperCase()} reading "${reading.source}" expanded to nothing.`,
      });
      continue;
    }
    for (const atom of atoms) {
      const book = BOOK_BY_ID.get(atom.bookId);
      const max = book?.chapters[atom.chapter - 1];
      if (!book || !max || atom.verse < 1 || atom.verse > max) {
        issues.push({
          level: "error",
          message: `${entry.startDate} ${track.toUpperCase()} cites ${atomKey(atom)}, which is outside the book.`,
        });
      }
      const wholeKey = `${atom.bookId} ${atom.chapter}:${atom.verse}`;
      if (atom.part === null) {
        if (seen.has(wholeKey) || seen.has(`${wholeKey}a`) || seen.has(`${wholeKey}b`)) {
          issues.push({
            level: "error",
            message: `${entry.startDate} ${track.toUpperCase()} repeats ${wholeKey}, already read on ${seen.get(wholeKey) ?? seen.get(`${wholeKey}a`) ?? seen.get(`${wholeKey}b`)}.`,
          });
        }
        seen.set(wholeKey, entry.startDate);
      } else {
        const partKey = `${wholeKey}${atom.part}`;
        if (seen.has(wholeKey) || seen.has(partKey)) {
          issues.push({
            level: "error",
            message: `${entry.startDate} ${track.toUpperCase()} repeats ${partKey}.`,
          });
        }
        seen.set(partKey, entry.startDate);
        if (seen.has(`${wholeKey}a`) && seen.has(`${wholeKey}b`)) {
          seen.set(wholeKey, entry.startDate);
        }
      }
      sequence.push(atom);
    }
  }

  const books = [...BOOK_BY_ID.values()].filter((book) => book.testament === track);
  const expected: Atom[] = [];
  for (const book of books) {
    book.chapters.forEach((verseCount, chapterIndex) => {
      for (let verse = 1; verse <= verseCount; verse += 1) {
        expected.push({ bookId: book.id, chapter: chapterIndex + 1, verse, part: null });
      }
    });
  }

  // Compare coverage rather than raw order first, then confirm canonical order.
  const coveredVerses = new Set(
    [...seen.keys()].filter((key) => !key.endsWith("a") && !key.endsWith("b")),
  );
  for (const atom of expected) {
    const key = `${atom.bookId} ${atom.chapter}:${atom.verse}`;
    if (!coveredVerses.has(key)) {
      issues.push({
        level: "error",
        message: `${track.toUpperCase()} never includes ${bookName(atom.bookId)} ${atom.chapter}:${atom.verse}.`,
      });
    }
  }

  let cursor = 0;
  for (const atom of sequence) {
    const current = expected[cursor];
    if (!current) {
      issues.push({
        level: "error",
        message: `${track.toUpperCase()} continues past the end of the canon at ${atomKey(atom)}.`,
      });
      break;
    }
    if (atom.bookId !== current.bookId || atom.chapter !== current.chapter || atom.verse !== current.verse) {
      // Partial verses occupy the same verse slot.
      if (
        atom.part &&
        atom.bookId === current.bookId &&
        atom.chapter === current.chapter &&
        atom.verse === current.verse
      ) {
        if (atom.part === "b") cursor += 1;
        continue;
      }
      issues.push({
        level: "error",
        message: `${track.toUpperCase()} order breaks: expected ${bookName(current.bookId)} ${current.chapter}:${current.verse}, found ${bookName(atom.bookId)} ${atom.chapter}:${atom.verse}${atom.part ?? ""}.`,
      });
      break;
    }
    if (atom.part === "a") continue;
    cursor += 1;
  }
  if (cursor !== expected.length) {
    const missing = expected[cursor];
    issues.push({
      level: "error",
      message: `${track.toUpperCase()} stops before the end of the canon${missing ? ` at ${bookName(missing.bookId)} ${missing.chapter}:${missing.verse}` : ""}.`,
    });
  }

  return issues;
}

function bookName(bookId: string): string {
  return BOOK_BY_ID.get(bookId)?.name ?? bookId;
}

export function entryForDate(entries: PlanEntry[], date: string): PlanEntry | undefined {
  return entries.find((entry) => entry.dates.includes(date));
}

export function headingBookId(alias: string): string | undefined {
  return bookIdFromAlias(alias);
}

const built = buildPlan();
export const PLAN_ENTRIES = built.entries;
export const PLAN_ISSUES = built.issues;
export const PLAN_BY_ID = new Map(PLAN_ENTRIES.map((entry) => [entry.id, entry]));
