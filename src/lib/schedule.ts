import { addUtcDays, isISODate, monthKey, weekdayUtc } from "./dates";
import { formatEntryLabel, PLAN_ENTRIES, type PlanEntry } from "./plan";

type ChecksLike = Record<string, { ot?: boolean; nt?: boolean }>;

export const DEFAULT_START_DATE = "2027-01-01";

export type ScheduleSegment = {
  fromIndex: number;
  startDate: string;
};

export type ScheduleState = {
  startDate: string;
  segments: ScheduleSegment[];
};

export type PaceStatus = {
  kind: "upcoming" | "on-track" | "ahead" | "behind" | "complete";
  days: number;
  label: string;
};

export type UnreadSummary = {
  complete: boolean;
  nextReading: string;
};

function emptyChecks(): { ot: boolean; nt: boolean } {
  return { ot: false, nt: false };
}

export function defaultSchedule(startDate = DEFAULT_START_DATE): ScheduleState {
  const safeStart = isISODate(startDate) ? startDate : DEFAULT_START_DATE;
  return {
    startDate: safeStart,
    segments: [{ fromIndex: 0, startDate: safeStart }],
  };
}

export function sanitizeSchedule(raw: unknown): ScheduleState {
  if (!raw || typeof raw !== "object") return defaultSchedule();
  const value = raw as { startDate?: unknown; segments?: unknown };
  const startDate =
    typeof value.startDate === "string" && isISODate(value.startDate)
      ? value.startDate
      : DEFAULT_START_DATE;

  const segments: ScheduleSegment[] = [];
  if (Array.isArray(value.segments)) {
    for (const item of value.segments) {
      if (!item || typeof item !== "object") continue;
      const row = item as { fromIndex?: unknown; startDate?: unknown };
      const fromIndex = Number(row.fromIndex);
      if (!Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= PLAN_ENTRIES.length) continue;
      if (typeof row.startDate !== "string" || !isISODate(row.startDate)) continue;
      segments.push({ fromIndex, startDate: row.startDate });
    }
  }

  segments.sort((a, b) => a.fromIndex - b.fromIndex);
  const unique: ScheduleSegment[] = [];
  for (const segment of segments) {
    if (unique.length && unique[unique.length - 1].fromIndex === segment.fromIndex) {
      unique[unique.length - 1] = segment;
    } else {
      unique.push(segment);
    }
  }

  if (unique.length === 0 || unique[0].fromIndex !== 0) {
    return defaultSchedule(startDate);
  }

  return { startDate, segments: unique };
}

export function scheduleFromStartDate(startDate: string): ScheduleState {
  return defaultSchedule(startDate);
}

type Slot = {
  kind: "day" | "weekend";
  startDate: string;
  endDate: string;
  dates: string[];
};

function nextSlot(cursor: string, firstSlot: boolean): { slot: Slot; nextCursor: string } {
  const dow = weekdayUtc(cursor);
  if (dow === 6) {
    const sunday = addUtcDays(cursor, 1);
    return {
      slot: { kind: "weekend", startDate: cursor, endDate: sunday, dates: [cursor, sunday] },
      nextCursor: addUtcDays(sunday, 1),
    };
  }
  // Sunday starts a one-day reading only when it is the first slot of a segment.
  // Later Sundays are consumed with the preceding Saturday.
  void firstSlot;
  return {
    slot: { kind: "day", startDate: cursor, endDate: cursor, dates: [cursor] },
    nextCursor: addUtcDays(cursor, 1),
  };
}

export function scheduleEntries(
  source: PlanEntry[],
  state: ScheduleState,
): PlanEntry[] {
  const schedule = sanitizeSchedule(state);
  const result: PlanEntry[] = [];
  const includeYear = planSpansYears(schedule, source.length);

  for (let segmentIndex = 0; segmentIndex < schedule.segments.length; segmentIndex += 1) {
    const segment = schedule.segments[segmentIndex];
    const endIndex =
      segmentIndex + 1 < schedule.segments.length
        ? schedule.segments[segmentIndex + 1].fromIndex
        : source.length;
    let cursor = segment.startDate;
    for (let index = segment.fromIndex; index < endIndex; index += 1) {
      const sourceEntry = source[index];
      if (!sourceEntry) break;
      const { slot, nextCursor } = nextSlot(cursor, index === segment.fromIndex);
      result.push({
        ...sourceEntry,
        kind: slot.kind,
        startDate: slot.startDate,
        endDate: slot.endDate,
        dates: slot.dates,
        month: Number(slot.startDate.slice(5, 7)),
        label: formatEntryLabel(slot.kind, slot.startDate, slot.endDate, includeYear),
      });
      cursor = nextCursor;
    }
  }

  return result;
}

function planSpansYears(state: ScheduleState, count: number): boolean {
  const entries = [];
  const schedule = sanitizeSchedule(state);
  for (let segmentIndex = 0; segmentIndex < schedule.segments.length; segmentIndex += 1) {
    const segment = schedule.segments[segmentIndex];
    const endIndex =
      segmentIndex + 1 < schedule.segments.length
        ? schedule.segments[segmentIndex + 1].fromIndex
        : count;
    let cursor = segment.startDate;
    for (let index = segment.fromIndex; index < endIndex; index += 1) {
      const { slot, nextCursor } = nextSlot(cursor, index === segment.fromIndex);
      entries.push(slot);
      cursor = nextCursor;
    }
  }
  if (entries.length === 0) return false;
  return entries[0].startDate.slice(0, 4) !== entries[entries.length - 1].endDate.slice(0, 4);
}

export function entryForDate(entries: PlanEntry[], date: string): PlanEntry | undefined {
  const matches = entries.filter((entry) => entry.dates.includes(date));
  if (matches.length <= 1) return matches[0];
  return matches[matches.length - 1];
}

export function nextEntryAfterToday(
  entries: PlanEntry[],
  today: string,
  todayEntry: PlanEntry | undefined,
): PlanEntry | undefined {
  if (todayEntry) {
    const index = entries.findIndex((entry) => entry.id === todayEntry.id);
    return index >= 0 ? entries[index + 1] : undefined;
  }
  return entries.find((entry) => entry.startDate > today);
}

export function entryForDatePreferIncomplete(
  entries: PlanEntry[],
  date: string,
  checks: ChecksLike,
): PlanEntry | undefined {
  const matches = entries.filter((entry) => entry.dates.includes(date));
  const incomplete = matches.find((entry) => {
    const state = checks[entry.id] ?? emptyChecks();
    return !state.ot || !state.nt;
  });
  return incomplete ?? matches[matches.length - 1];
}

export function firstIncompleteIndex(entries: PlanEntry[], checks: ChecksLike): number {
  return entries.findIndex((entry) => {
    const state = checks[entry.id] ?? emptyChecks();
    return !state.ot || !state.nt;
  });
}

export function shiftRemainingToDate(
  state: ScheduleState,
  entries: PlanEntry[],
  checks: ChecksLike,
  targetDate: string,
): ScheduleState {
  const firstInc = firstIncompleteIndex(entries, checks);
  if (firstInc < 0 || !isISODate(targetDate)) return sanitizeSchedule(state);

  const current = sanitizeSchedule(state);
  const kept = current.segments.filter((segment) => segment.fromIndex < firstInc);
  if (kept.length === 0 || kept[0].fromIndex !== 0) {
    kept.unshift({ fromIndex: 0, startDate: current.startDate });
  }
  kept.push({ fromIndex: firstInc, startDate: targetDate });
  return { startDate: current.startDate, segments: kept };
}

export function planBounds(entries: PlanEntry[]): { startDate: string; endDate: string } {
  return {
    startDate: entries[0]?.startDate ?? DEFAULT_START_DATE,
    endDate: entries[entries.length - 1]?.endDate ?? DEFAULT_START_DATE,
  };
}

function indexForDate(entries: PlanEntry[], today: string): number {
  const direct = entries.findIndex((entry) => entry.dates.includes(today));
  if (direct >= 0) return direct;
  if (entries.length === 0) return -1;
  if (today < entries[0].startDate) return -1;
  if (today > entries[entries.length - 1].endDate) return entries.length;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index].endDate < today) return index;
  }
  return -1;
}

export function paceStatus(entries: PlanEntry[], checks: ChecksLike, today: string): PaceStatus {
  const firstInc = firstIncompleteIndex(entries, checks);
  if (firstInc < 0) {
    return { kind: "complete", days: 0, label: "Plan complete" };
  }

  const { startDate, endDate } = planBounds(entries);
  if (today < startDate) {
    return { kind: "upcoming", days: 0, label: "Not started" };
  }

  const todayIndex = indexForDate(entries, today);
  if (today > endDate) {
    const days = entries.length - firstInc;
    return {
      kind: "behind",
      days,
      label: days === 1 ? "1 reading behind" : `${days} readings behind`,
    };
  }

  if (todayIndex < 0) {
    return { kind: "on-track", days: 0, label: "On track" };
  }

  const delta = todayIndex - firstInc;
  if (delta > 0) {
    return {
      kind: "behind",
      days: delta,
      label: delta === 1 ? "1 reading behind" : `${delta} readings behind`,
    };
  }
  if (delta < 0) {
    const days = -delta;
    return {
      kind: "ahead",
      days,
      label: days === 1 ? "1 reading ahead" : `${days} readings ahead`,
    };
  }
  return { kind: "on-track", days: 0, label: "On track" };
}

export function unreadPassageSummary(entries: PlanEntry[], checks: ChecksLike): UnreadSummary {
  const index = firstIncompleteIndex(entries, checks);
  if (index < 0) return { complete: true, nextReading: "" };
  const entry = entries[index];
  const state = checks[entry.id] ?? emptyChecks();
  const parts: string[] = [];
  if (!state.ot) parts.push(entry.ot.label);
  if (!state.nt) parts.push(entry.nt.label);
  return { complete: false, nextReading: parts.join(" · ") };
}

export function scheduledMonthGroups(entries: PlanEntry[]): { key: string; entries: PlanEntry[] }[] {
  const groups: { key: string; entries: PlanEntry[] }[] = [];
  for (const entry of entries) {
    const key = monthKey(entry.startDate);
    const last = groups[groups.length - 1];
    if (!last || last.key !== key) groups.push({ key, entries: [entry] });
    else last.entries.push(entry);
  }
  return groups;
}

export function originalPlanMatchesDefaultSchedule(): boolean {
  const scheduled = scheduleEntries(PLAN_ENTRIES, defaultSchedule());
  if (scheduled.length !== PLAN_ENTRIES.length) return false;
  return scheduled.every((entry, index) => {
    const original = PLAN_ENTRIES[index];
    return (
      entry.id === original.id &&
      entry.startDate === original.startDate &&
      entry.endDate === original.endDate &&
      entry.kind === original.kind &&
      entry.dates.join(",") === original.dates.join(",")
    );
  });
}
