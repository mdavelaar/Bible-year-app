"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SettingsSheet } from "@/components/SettingsSheet";
import {
  applyAppearance,
  loadAppearance,
  saveAppearance,
  type AppearanceMode,
} from "@/lib/appearance";
import { formatIsoLong, formatLocalLong, formatMonthHeading, localISODate } from "@/lib/dates";
import { bookProgress, isLongBookLabel } from "@/lib/book-progress";
import { PLAN_ENTRIES, type PlanEntry, type Track } from "@/lib/plan";
import {
  backupPayload,
  loadProgress,
  parseBackup,
  requestPersistentStorage,
  saveProgress,
  type Checks,
} from "@/lib/progress-store";
import {
  detectedTimeZone,
  loadReminderPrefs,
  saveReminderPrefs,
  syncPushSubscription,
  type NextReadingSync,
  type ReminderPrefs,
} from "@/lib/push";
import { readingEsvUrl } from "@/lib/reference";
import {
  defaultSchedule,
  entryForDatePreferIncomplete,
  firstIncompleteIndex,
  nextEntryAfterToday,
  paceStatus,
  planBounds,
  scheduleEntries,
  scheduleFromStartDate,
  scheduledMonthGroups,
  shiftRemainingToDate,
  unreadPassageSummary,
  type ScheduleState,
} from "@/lib/schedule";

type View = "today" | "progress";

const BANNER_DISMISS_KEY = "bible-year-banner-dismiss";

function emptyChecks(): { ot: boolean; nt: boolean } {
  return { ot: false, nt: false };
}

function viewFromParam(value: string | null): View | null {
  if (value === "today" || value === "catchup") return "today";
  if (value === "progress" || value === "year") return "progress";
  return null;
}

function readDismissed(): { behind?: string; ahead?: string } {
  try {
    const raw = localStorage.getItem(BANNER_DISMISS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { behind?: string; ahead?: string };
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function sameReminderPrefs(left: ReminderPrefs | null, right: ReminderPrefs): boolean {
  return Boolean(
    left &&
      left.enabled === right.enabled &&
      left.hour === right.hour &&
      left.minute === right.minute &&
      left.timezone === right.timezone,
  );
}

export function ReadingApp() {
  const [view, setView] = useState<View>("today");
  const [today, setToday] = useState(() => localISODate());
  const [checks, setChecks] = useState<Checks>({});
  const [schedule, setSchedule] = useState<ScheduleState>(defaultSchedule);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openMonth, setOpenMonth] = useState<string>(() => localISODate().slice(0, 7));
  const [dismissed, setDismissed] = useState<{ behind?: string; ahead?: string }>({});
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPrefs | null>(null);
  const [appearance, setAppearance] = useState<AppearanceMode>("auto");
  const checksRef = useRef<Checks>({});
  const scheduleRef = useRef<ScheduleState>(defaultSchedule());
  const reminderPrefsRef = useRef<ReminderPrefs | null>(null);
  const syncTimer = useRef<number | null>(null);
  const retryTimer = useRef<number | null>(null);

  const entries = useMemo(() => scheduleEntries(PLAN_ENTRIES, schedule), [schedule]);
  const bounds = useMemo(() => planBounds(entries), [entries]);
  const unread = useMemo(() => unreadPassageSummary(entries, checks), [entries, checks]);
  const readingSync: NextReadingSync = unread;
  const pace = useMemo(() => paceStatus(entries, checks, today), [entries, checks, today]);

  const persist = useCallback(async (nextChecks: Checks, nextSchedule: ScheduleState) => {
    await saveProgress({ checks: nextChecks, schedule: nextSchedule });
  }, []);

  const applyReminderPrefs = useCallback((prefs: ReminderPrefs) => {
    const timezone = detectedTimeZone();
    const nextPrefs = prefs.timezone === timezone ? prefs : { ...prefs, timezone };
    const previous = reminderPrefsRef.current;
    reminderPrefsRef.current = nextPrefs;
    if (sameReminderPrefs(previous, nextPrefs)) return nextPrefs;
    saveReminderPrefs(nextPrefs);
    setReminderPrefs(nextPrefs);
    return nextPrefs;
  }, []);

  const queuePushSync = useCallback((prefs?: ReminderPrefs | null, nextUnread?: NextReadingSync) => {
    const currentPrefs = prefs ?? reminderPrefsRef.current ?? loadReminderPrefs();
    const payload = nextUnread ?? unreadPassageSummary(
      scheduleEntries(PLAN_ENTRIES, scheduleRef.current),
      checksRef.current,
    );
    if (syncTimer.current) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      const nextPrefs = applyReminderPrefs(currentPrefs);
      syncPushSubscription(nextPrefs, payload)
        .then((result) => {
          if (result.retryAfterMs == null) return;
          if (retryTimer.current) window.clearTimeout(retryTimer.current);
          retryTimer.current = window.setTimeout(() => {
            queuePushSync(reminderPrefsRef.current);
          }, result.retryAfterMs);
        })
        .catch(() => undefined);
    }, 500);
  }, [applyReminderPrefs]);

  const load = useCallback(async () => {
    const loaded = await loadProgress();
    checksRef.current = loaded.checks;
    scheduleRef.current = loaded.schedule;
    setChecks(loaded.checks);
    setSchedule(loaded.schedule);
  }, []);

  useEffect(() => {
    let cancelled = false;
    requestPersistentStorage().catch(() => undefined);
    load()
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Progress on this device could not be read.");
          setReady(true);
        }
      });

    const refreshDate = () => setToday(localISODate());
    const syncVisible = () => {
      refreshDate();
      load().catch(() => undefined);
      const prefs = applyReminderPrefs(loadReminderPrefs());
      queuePushSync(prefs);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") syncVisible();
    };
    const onOnline = () => {
      queuePushSync();
    };
    const params = new URLSearchParams(window.location.search);
    const mapped = viewFromParam(params.get("view"));
    if (mapped) setView(mapped);
    setDismissed(readDismissed());
    applyReminderPrefs(loadReminderPrefs());
    const loadedAppearance = loadAppearance();
    setAppearance(loadedAppearance);
    applyAppearance(loadedAppearance);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => {
      if (loadAppearance() === "auto") applyAppearance("auto");
    };
    media.addEventListener("change", onScheme);

    const onWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === "OPEN_TODAY") setView("today");
    };
    window.addEventListener("focus", syncVisible);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    const timer = window.setInterval(refreshDate, 60_000);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", syncVisible);
      window.removeEventListener("online", onOnline);
      media.removeEventListener("change", onScheme);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
      window.clearInterval(timer);
      if (syncTimer.current) window.clearTimeout(syncTimer.current);
      if (retryTimer.current) window.clearTimeout(retryTimer.current);
    };
  }, [applyReminderPrefs, load, queuePushSync]);

  useEffect(() => {
    reminderPrefsRef.current = reminderPrefs;
  }, [reminderPrefs]);

  useEffect(() => {
    if (!ready) return;
    queuePushSync(reminderPrefsRef.current, {
      nextReading: readingSync.nextReading,
      complete: readingSync.complete,
    });
  }, [
    ready,
    reminderPrefs?.enabled,
    reminderPrefs?.hour,
    reminderPrefs?.minute,
    reminderPrefs?.timezone,
    readingSync.nextReading,
    readingSync.complete,
    queuePushSync,
  ]);

  const totals = useMemo(() => {
    let done = 0;
    for (const entry of PLAN_ENTRIES) {
      const state = checks[entry.id] ?? emptyChecks();
      if (state.ot) done += 1;
      if (state.nt) done += 1;
    }
    return { done, total: PLAN_ENTRIES.length * 2 };
  }, [checks]);

  const todayEntry = entryForDatePreferIncomplete(entries, today, checks);
  const tomorrowEntry = nextEntryAfterToday(entries, today, todayEntry);
  const beforePlan = today < bounds.startDate;
  const afterPlan = today > bounds.endDate;
  const planSpansYears = bounds.startDate.slice(0, 4) !== bounds.endDate.slice(0, 4);

  const catchUp = useMemo(() => {
    return entries.filter((entry) => {
      if (entry.endDate >= today) return false;
      const state = checks[entry.id] ?? emptyChecks();
      return !state.ot || !state.nt;
    });
  }, [checks, entries, today]);

  const pastDue = useMemo(() => {
    return entries.filter((entry) => entry.endDate < today);
  }, [entries, today]);

  function changeView(next: View) {
    setView(next);
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    window.history.replaceState({}, "", url);
  }

  async function toggle(entryId: string, track: Track) {
    const previous = checksRef.current[entryId] ?? emptyChecks();
    const nextChecks = {
      ...checksRef.current,
      [entryId]: { ...previous, [track]: !previous[track] },
    };
    checksRef.current = nextChecks;
    setChecks(nextChecks);
    setError("");
    try {
      await persist(nextChecks, scheduleRef.current);
    } catch {
      const reverted = {
        ...checksRef.current,
        [entryId]: { ...(checksRef.current[entryId] ?? emptyChecks()), [track]: previous[track] },
      };
      checksRef.current = reverted;
      setChecks(reverted);
      setError("That change could not be saved on this device.");
    }
  }

  async function uncompleteDay(entryId: string) {
    const previous = checksRef.current[entryId] ?? emptyChecks();
    const nextChecks = {
      ...checksRef.current,
      [entryId]: { ot: false, nt: false },
    };
    checksRef.current = nextChecks;
    setChecks(nextChecks);
    setError("");
    try {
      await persist(nextChecks, scheduleRef.current);
    } catch {
      const reverted = {
        ...checksRef.current,
        [entryId]: previous,
      };
      checksRef.current = reverted;
      setChecks(reverted);
      setError("That change could not be saved on this device.");
    }
  }

  async function updateSchedule(nextSchedule: ScheduleState) {
    const previous = scheduleRef.current;
    scheduleRef.current = nextSchedule;
    setSchedule(nextSchedule);
    setError("");
    try {
      await persist(checksRef.current, nextSchedule);
    } catch {
      scheduleRef.current = previous;
      setSchedule(previous);
      setError("That schedule change could not be saved on this device.");
    }
  }

  async function downloadBackup() {
    const payload = backupPayload({ checks, schedule });
    const file = new File([payload], "bible-year-progress.json", { type: "application/json" });
    const shareData = { files: [file], title: "Bible Year backup" };
    if (navigator.canShare?.(shareData)) {
      try {
        await navigator.share(shareData);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "bible-year-progress.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function changeAppearance(mode: AppearanceMode) {
    setAppearance(mode);
    saveAppearance(mode);
    applyAppearance(mode);
  }

  async function clearProgress() {
    if (!window.confirm("Reset reading progress on this device? Your start date will stay the same.")) {
      return;
    }
    const nextSchedule = scheduleFromStartDate(scheduleRef.current.startDate);
    setError("");
    try {
      await persist({}, nextSchedule);
      checksRef.current = {};
      scheduleRef.current = nextSchedule;
      setChecks({});
      setSchedule(nextSchedule);
    } catch {
      setError("Progress could not be cleared on this device.");
    }
  }

  async function restoreBackup(file: File) {
    setError("");
    try {
      const parsed = parseBackup(await file.text());
      if (!window.confirm("Replace the progress saved on this device with this backup?")) return;
      const nextSchedule = parsed.schedule ?? scheduleRef.current;
      await persist(parsed.checks, nextSchedule);
      checksRef.current = parsed.checks;
      scheduleRef.current = nextSchedule;
      setChecks(parsed.checks);
      setSchedule(nextSchedule);
    } catch {
      setError("That backup could not be restored.");
    }
  }

  function dismissBanner(kind: "behind" | "ahead") {
    const next = { ...dismissed, [kind]: today };
    setDismissed(next);
    try {
      localStorage.setItem(BANNER_DISMISS_KEY, JSON.stringify(next));
    } catch {
      // Dismissal still applies for this session.
    }
  }

  async function applyShift() {
    const next = shiftRemainingToDate(scheduleRef.current, entries, checksRef.current, today);
    await updateSchedule(next);
  }

  const percent = totals.total === 0 ? 0 : (totals.done / totals.total) * 100;
  const percentLabel = totals.done === 0 ? "0%" : `${percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;
  const showBehind = pace.kind === "behind" && pace.days >= 2 && dismissed.behind !== today;
  const showAhead = pace.kind === "ahead" && pace.days >= 2 && dismissed.ahead !== today
    && firstIncompleteIndex(entries, checks) >= 0
    && entries.filter((entry) => entry.endDate < today || entry.dates.includes(today)).every((entry) => {
      const state = checks[entry.id] ?? emptyChecks();
      return state.ot && state.nt;
    });

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Bible in a Year</p>
          <h1>{titleFor(view, today, beforePlan, afterPlan)}</h1>
        </div>
        <button
          type="button"
          className="settings-btn"
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          <GearIcon />
        </button>
      </header>

      <section className="progress-card" aria-label="Year progress">
        <div className="progress-meta">
          <span>{totals.done} of {totals.total} readings</span>
          <span>{percentLabel}</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
      </section>

      {!ready ? <p className="help">Loading your progress…</p> : null}

      {view === "today" ? (
        <TodayView
          today={today}
          beforePlan={beforePlan}
          afterPlan={afterPlan}
          startDate={bounds.startDate}
          entry={todayEntry}
          tomorrowEntry={tomorrowEntry}
          entries={entries}
          firstEntry={entries[0]}
          checks={checks}
          catchUp={catchUp}
          pastDue={pastDue}
          showBehind={showBehind}
          showAhead={showAhead}
          behindDays={pace.days}
          aheadDays={pace.days}
          onToggle={toggle}
          onUncomplete={uncompleteDay}
          onShift={applyShift}
          onDismissBehind={() => dismissBanner("behind")}
          onDismissAhead={() => dismissBanner("ahead")}
        />
      ) : null}

      {view === "progress" ? (
        <ProgressView
          entries={entries}
          checks={checks}
          paceLabel={pace.label}
          finishDate={bounds.endDate}
          planSpansYears={planSpansYears}
          openMonth={openMonth}
          onOpenMonth={setOpenMonth}
          onToggle={toggle}
        />
      ) : null}

      <p className="status-line" role="status">{error}</p>

      <nav className="bottom-nav" aria-label="Main">
        {(
          [
            ["today", "Readings"],
            ["progress", "Progress"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => changeView(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <SettingsSheet
        open={settingsOpen}
        startDate={schedule.startDate}
        appearance={appearance}
        reading={readingSync}
        onClose={() => setSettingsOpen(false)}
        onStartDateChange={(value) => {
          updateSchedule(scheduleFromStartDate(value)).catch(() => undefined);
        }}
        onStartToday={() => {
          if (!window.confirm("Start your plan today?")) return;
          updateSchedule(scheduleFromStartDate(localISODate())).catch(() => undefined);
        }}
        onAppearanceChange={changeAppearance}
        onBackup={() => {
          downloadBackup().catch(() => undefined);
        }}
        onRestore={(file) => {
          restoreBackup(file).catch(() => undefined);
        }}
        onClearProgress={() => {
          clearProgress().catch(() => undefined);
        }}
        onPrefsChange={(prefs) => {
          const nextPrefs = applyReminderPrefs(prefs);
          queuePushSync(nextPrefs, readingSync);
        }}
      />
    </div>
  );
}

function titleFor(
  view: View,
  today: string,
  beforePlan: boolean,
  afterPlan: boolean,
): string {
  if (view === "progress") return "Progress";
  if (beforePlan) return "Coming soon";
  if (afterPlan) return "Plan complete";
  return formatLocalLong(new Date(`${today}T12:00:00`));
}

function TodayView({
  today,
  beforePlan,
  afterPlan,
  startDate,
  entry,
  tomorrowEntry,
  entries,
  firstEntry,
  checks,
  catchUp,
  pastDue,
  showBehind,
  showAhead,
  behindDays,
  aheadDays,
  onToggle,
  onUncomplete,
  onShift,
  onDismissBehind,
  onDismissAhead,
}: {
  today: string;
  beforePlan: boolean;
  afterPlan: boolean;
  startDate: string;
  entry: PlanEntry | undefined;
  tomorrowEntry: PlanEntry | undefined;
  entries: PlanEntry[];
  firstEntry: PlanEntry;
  checks: Checks;
  catchUp: PlanEntry[];
  pastDue: PlanEntry[];
  showBehind: boolean;
  showAhead: boolean;
  behindDays: number;
  aheadDays: number;
  onToggle: (entryId: string, track: Track) => void;
  onUncomplete: (entryId: string) => void;
  onShift: () => void;
  onDismissBehind: () => void;
  onDismissAhead: () => void;
}) {
  const [readAheadCount, setReadAheadCount] = useState(0);
  useEffect(() => {
    setReadAheadCount(0);
  }, [today]);

  const todayDone = Boolean(entry && (checks[entry.id]?.ot && checks[entry.id]?.nt));
  const tomorrowDone = Boolean(tomorrowEntry && checks[tomorrowEntry.id]?.ot && checks[tomorrowEntry.id]?.nt);
  const tomorrowIndex = tomorrowEntry ? entries.findIndex((item) => item.id === tomorrowEntry.id) : -1;
  const readAheadEntries = useMemo(
    () => (tomorrowIndex >= 0 ? entries.slice(tomorrowIndex + 1, tomorrowIndex + 1 + readAheadCount) : []),
    [entries, readAheadCount, tomorrowIndex],
  );
  const nextReadAhead =
    tomorrowIndex >= 0 ? entries[tomorrowIndex + 1 + readAheadCount] : undefined;
  const readAheadReady =
    todayDone &&
    tomorrowDone &&
    readAheadEntries.every((item) => checks[item.id]?.ot && checks[item.id]?.nt);

  const watchedEntries = useMemo(() => {
    const list = [...pastDue];
    if (entry) list.push(entry);
    if (tomorrowEntry) list.push(tomorrowEntry);
    list.push(...readAheadEntries);
    return list;
  }, [entry, pastDue, readAheadEntries, tomorrowEntry]);
  const completion = useDayCompletion(checks, watchedEntries);

  const todayVisible = Boolean(!beforePlan && !afterPlan && entry && completion.isVisible(entry));
  const tomorrowVisible = Boolean(!beforePlan && tomorrowEntry && completion.isVisible(tomorrowEntry));
  const visibleReadAhead = readAheadEntries.filter((item) => completion.isVisible(item));
  const catchUpVisible = pastDue.some((item) => completion.isVisible(item));
  const nothingLeft =
    !beforePlan &&
    !afterPlan &&
    !todayVisible &&
    !tomorrowVisible &&
    visibleReadAhead.length === 0 &&
    !catchUpVisible &&
    Boolean(entry ? todayDone : true) &&
    Boolean(!tomorrowEntry || tomorrowDone);

  async function undoComplete() {
    if (!completion.toast) return;
    const entryId = completion.toast.entryId;
    completion.clearToast();
    await onUncomplete(entryId);
  }

  return (
    <>
      {showBehind ? (
        <section className="notice banner">
          <p>You’re {behindDays} readings behind. Want to shift your remaining readings to start fresh today, or catch up on your own?</p>
          <div className="banner-actions">
            <button type="button" className="banner-primary" onClick={onShift}>Shift schedule</button>
            <button type="button" onClick={onDismissBehind}>I’ll catch up</button>
          </div>
        </section>
      ) : null}

      {showAhead ? (
        <section className="notice banner">
          <p>You’re {aheadDays} readings ahead. Want to move your schedule up so your next unread reading is today, or keep your buffer?</p>
          <div className="banner-actions">
            <button type="button" className="banner-primary" onClick={onShift}>Move schedule up</button>
            <button type="button" onClick={onDismissAhead}>Keep buffer</button>
          </div>
        </section>
      ) : null}

      {beforePlan ? (
        <>
          <section className="notice">
            <p>The plan starts {formatIsoLong(startDate, true)}.</p>
            <p>You can look ahead now. Today is {formatLocalLong(new Date(`${today}T12:00:00`), true)}.</p>
          </section>
          <p className="section-title">Up Next</p>
          <EntryReadings entry={firstEntry} checks={checks} onToggle={onToggle} />
        </>
      ) : null}

      {pastDue.length > 0 ? (
        <CatchUpSection
          entries={pastDue}
          checks={checks}
          leaving={completion.leaving}
          isVisible={completion.isVisible}
          onToggle={onToggle}
        />
      ) : null}

      {afterPlan ? (
        <section className="notice">
          <p>The scheduled readings are finished.</p>
          <p>{catchUp.length > 0 ? "Catch up on anything still open above, or use Progress to look back." : "Use Progress to look back."}</p>
        </section>
      ) : null}

      {!beforePlan && !afterPlan && !entry ? (
        <section className="notice">
          <p>No reading is listed for today.</p>
        </section>
      ) : null}

      {todayVisible && entry ? (
        <CompletingShell leaving={completion.leaving[entry.id]}>
          <p className="section-title">{entry.kind === "weekend" ? entry.label : "Today’s readings"}</p>
          <EntryReadings entry={entry} checks={checks} onToggle={onToggle} />
        </CompletingShell>
      ) : null}

      {tomorrowVisible && tomorrowEntry ? (
        <CompletingShell leaving={completion.leaving[tomorrowEntry.id]}>
          <div className="tomorrow-block">
            <p className="section-title">Tomorrow</p>
            <p className="item-date">{tomorrowEntry.label}</p>
            <EntryReadings entry={tomorrowEntry} checks={checks} onToggle={onToggle} />
          </div>
        </CompletingShell>
      ) : null}

      {visibleReadAhead.map((item) => (
        <CompletingShell key={item.id} leaving={completion.leaving[item.id]}>
          <div className="tomorrow-block">
            <p className="section-title">{item.kind === "weekend" ? "Weekend" : item.label}</p>
            <EntryReadings entry={item} checks={checks} onToggle={onToggle} />
          </div>
        </CompletingShell>
      ))}

      {nothingLeft ? <p className="caught-up">You’re caught up for today</p> : null}

      {readAheadReady && nextReadAhead ? (
        <button
          type="button"
          className="read-ahead-btn"
          onClick={() => setReadAheadCount((count) => count + 1)}
        >
          {readAheadPrompt(nextReadAhead)}
        </button>
      ) : null}

      {completion.toast ? (
        <div className="complete-toast" role="status">
          <span aria-hidden="true">✓</span>
          <span>{completion.toast.label}</span>
          <button type="button" className="complete-toast-undo" onClick={() => { undoComplete().catch(() => undefined); }}>
            Undo
          </button>
        </div>
      ) : null}
    </>
  );
}

function readAheadPrompt(entry: PlanEntry): string {
  if (entry.kind === "weekend") return "Want to read ahead? See the weekend reading";
  const weekday = new Date(`${entry.startDate}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
  return `Want to read ahead? See ${weekday}’s reading`;
}

function EntryReadings({
  entry,
  checks,
  onToggle,
}: {
  entry: PlanEntry;
  checks: Checks;
  onToggle: (entryId: string, track: Track) => void;
}) {
  const state = checks[entry.id] ?? emptyChecks();
  const complete = state.ot && state.nt;
  return (
    <article className={`day-card${complete ? " done" : ""}`}>
      <ReadingRow
        label="Old Testament"
        passage={entry.ot.label}
        query={entry.ot.query}
        done={state.ot}
        onToggle={() => onToggle(entry.id, "ot")}
      />
      <ReadingRow
        label="New Testament"
        passage={entry.nt.label}
        query={entry.nt.query}
        done={state.nt}
        onToggle={() => onToggle(entry.id, "nt")}
      />
    </article>
  );
}

function ReadingRow({
  label,
  passage,
  query,
  done,
  onToggle,
}: {
  label: string;
  passage: string;
  query: string;
  done: boolean;
  onToggle: () => void;
}) {
  return (
    <div className={`day-row${done ? " done" : ""}`}>
      <div>
        <p className="track-label">{label}</p>
        <a
          className="passage-link"
          href={readingEsvUrl(query)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>{passage}</span>
          <ChevronIcon />
        </a>
      </div>
      <button
        type="button"
        className="check-btn"
        aria-pressed={done}
        aria-label={done ? `Mark ${passage} unread` : `Mark ${passage} read`}
        onClick={onToggle}
      >
        {done ? "✓" : ""}
      </button>
    </div>
  );
}

function ChevronIcon() {
  return (
    <svg className="passage-chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        d="M6 3.5 10.5 8 6 12.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function dayCompleteLabel(entry: PlanEntry): string {
  const start = new Date(`${entry.startDate}T12:00:00`);
  return `${start.toLocaleDateString("en-US", { month: "long", day: "numeric" })} complete`;
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function CompletingShell({
  leaving,
  children,
}: {
  leaving?: "hold" | "collapse";
  children: ReactNode;
}) {
  return (
    <div className={`catch-entry-shell${leaving === "collapse" ? " leaving" : ""}`}>
      <div className="catch-entry-inner">{children}</div>
    </div>
  );
}

function useDayCompletion(checks: Checks, entries: PlanEntry[]) {
  const [leaving, setLeaving] = useState<Record<string, "hold" | "collapse">>({});
  const [toast, setToast] = useState<{ entryId: string; label: string } | null>(null);
  const [, setTick] = useState(0);
  const timers = useRef<Record<string, number[]>>({});
  const toastTimer = useRef<number | null>(null);
  const seenIncomplete = useRef<Set<string>>(new Set());
  const dismissed = useRef<Set<string>>(new Set());

  function clearEntryTimers(entryId: string) {
    for (const timer of timers.current[entryId] ?? []) window.clearTimeout(timer);
    delete timers.current[entryId];
  }

  function clearToast() {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = null;
    setToast(null);
  }

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      for (const entryId of Object.keys(activeTimers)) {
        for (const timer of activeTimers[entryId] ?? []) window.clearTimeout(timer);
      }
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    for (const entry of entries) {
      const state = checks[entry.id] ?? emptyChecks();
      const complete = state.ot && state.nt;
      if (!complete) {
        dismissed.current.delete(entry.id);
        seenIncomplete.current.add(entry.id);
        if (leaving[entry.id] || timers.current[entry.id]) {
          clearEntryTimers(entry.id);
          setLeaving((current) => {
            const next = { ...current };
            delete next[entry.id];
            return next;
          });
        }
        continue;
      }
      if (dismissed.current.has(entry.id)) continue;
      if (!seenIncomplete.current.has(entry.id)) continue;
      if (leaving[entry.id] || timers.current[entry.id]) continue;

      const reduced = prefersReducedMotion();
      const holdMs = reduced ? 0 : 520;
      const collapseMs = reduced ? 0 : 360;
      const finishRemoval = () => {
        dismissed.current.add(entry.id);
        seenIncomplete.current.delete(entry.id);
        setLeaving((current) => {
          const next = { ...current };
          delete next[entry.id];
          return next;
        });
        clearEntryTimers(entry.id);
        setTick((value) => value + 1);
      };
      const holdTimer = window.setTimeout(() => {
        setToast({ entryId: entry.id, label: dayCompleteLabel(entry) });
        if (toastTimer.current) window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(() => setToast(null), 5000);
        if (reduced) {
          finishRemoval();
          return;
        }
        setLeaving((current) => ({ ...current, [entry.id]: "collapse" }));
        const removeTimer = window.setTimeout(finishRemoval, collapseMs);
        timers.current[entry.id] = [removeTimer];
      }, holdMs);
      timers.current[entry.id] = [holdTimer];
      setLeaving((current) => ({ ...current, [entry.id]: "hold" }));
    }
  }, [checks, entries, leaving]);

  function isVisible(entry: PlanEntry) {
    const state = checks[entry.id] ?? emptyChecks();
    if (dismissed.current.has(entry.id) && state.ot && state.nt) return false;
    return !state.ot || !state.nt || Boolean(leaving[entry.id]);
  }

  return { leaving, toast, clearToast, isVisible };
}

function CatchUpSection({
  entries,
  checks,
  leaving,
  isVisible,
  onToggle,
}: {
  entries: PlanEntry[];
  checks: Checks;
  leaving: Record<string, "hold" | "collapse">;
  isVisible: (entry: PlanEntry) => boolean;
  onToggle: (entryId: string, track: Track) => void;
}) {
  const visible = entries.filter(isVisible);
  if (visible.length === 0) return null;

  return (
    <>
      <p className="section-title">Catch up</p>
      {visible.map((entry) => (
        <CompletingShell key={entry.id} leaving={leaving[entry.id]}>
          <div className="catch-entry">
            <p className="item-date">{entry.label}</p>
            <EntryReadings entry={entry} checks={checks} onToggle={onToggle} />
          </div>
        </CompletingShell>
      ))}
    </>
  );
}

function ProgressView({
  entries,
  checks,
  paceLabel,
  finishDate,
  planSpansYears,
  openMonth,
  onOpenMonth,
  onToggle,
}: {
  entries: PlanEntry[];
  checks: Checks;
  paceLabel: string;
  finishDate: string;
  planSpansYears: boolean;
  openMonth: string;
  onOpenMonth: (month: string) => void;
  onToggle: (entryId: string, track: Track) => void;
}) {
  const groups = scheduledMonthGroups(entries);
  const [mode, setMode] = useState<"books" | "overview">("books");
  const books = bookProgress(entries, checks);
  const otBooks = books.filter((book) => book.testament === "ot");
  const ntBooks = books.filter((book) => book.testament === "nt");

  return (
    <>
      <div className="progress-switch" role="group" aria-label="Progress view">
        <button type="button" aria-pressed={mode === "books"} onClick={() => setMode("books")}>By Book</button>
        <button type="button" aria-pressed={mode === "overview"} onClick={() => setMode("overview")}>Overview</button>
      </div>
      {mode === "books" ? (
        <div className="book-columns">
          <BookColumn title="Old Testament" books={otBooks} />
          <BookColumn title="New Testament" books={ntBooks} />
        </div>
      ) : (
        <>
      <section className="progress-stats">
        <p>{paceLabel}</p>
        <p>Finish date: {formatIsoLong(finishDate, true)}</p>
      </section>
      {groups.map((group) => {
        const doneCount = group.entries.reduce((sum, entry) => {
          const state = checks[entry.id] ?? emptyChecks();
          return sum + (state.ot ? 1 : 0) + (state.nt ? 1 : 0);
        }, 0);
        const open = openMonth === group.key;
        return (
          <section className="month-block" key={group.key}>
            <button
              type="button"
              className="month-head"
              aria-expanded={open}
              onClick={() => onOpenMonth(open ? "" : group.key)}
            >
              <strong>{formatMonthHeading(group.key, planSpansYears)}</strong>
              <span>{doneCount} of {group.entries.length * 2}</span>
            </button>
            {open
              ? group.entries.map((entry) => {
                  const state = checks[entry.id] ?? emptyChecks();
                  const complete = state.ot && state.nt;
                  return (
                    <div className={`browse-item${complete ? " complete" : ""}`} key={entry.id}>
                      <p className="item-date">{entry.label}{complete ? " · Done" : ""}</p>
                      <MiniRow
                        passage={entry.ot.label}
                        query={entry.ot.query}
                        done={state.ot}
                        onToggle={() => onToggle(entry.id, "ot")}
                      />
                      <MiniRow
                        passage={entry.nt.label}
                        query={entry.nt.query}
                        done={state.nt}
                        onToggle={() => onToggle(entry.id, "nt")}
                      />
                    </div>
                  );
                })
              : null}
          </section>
        );
      })}
        </>
      )}
    </>
  );
}

function BookColumn({
  title,
  books,
}: {
  title: string;
  books: ReturnType<typeof bookProgress>;
}) {
  return (
    <section className="book-column">
      <p className="section-title">{title}</p>
      {books.map((book) => {
        const percent = book.total === 0 ? 0 : (book.read / book.total) * 100;
        return (
          <div
            className={`book-pill${book.complete ? " complete" : ""}`}
            key={book.id}
            style={{ ["--fill" as string]: `${percent}%` }}
          >
            <span className={`book-name${isLongBookLabel(book.label) ? " long" : ""}`}>{book.label}</span>
            <span className="book-count">
              {book.complete ? "✓ " : ""}
              {book.read}/{book.total}
            </span>
          </div>
        );
      })}
    </section>
  );
}

function MiniRow({
  passage,
  query,
  done,
  onToggle,
}: {
  passage: string;
  query: string;
  done: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="mini-row">
      <a href={readingEsvUrl(query)} target="_blank" rel="noopener noreferrer">
        {passage}
      </a>
      <button
        type="button"
        className="mini-check"
        aria-pressed={done}
        aria-label={done ? `Mark ${passage} unread` : `Mark ${passage} read`}
        onClick={onToggle}
      >
        {done ? "✓" : ""}
      </button>
    </div>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        fill="currentColor"
        d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.55-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.48a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.82 14.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.23.4.32.64.22l2.39-.96c.5.39 1.04.7 1.63.94l.36 2.54c.05.24.26.42.5.42h3.8c.24 0 .45-.18.5-.42l.36-2.54c.59-.24 1.13-.55 1.63-.94l2.39.96c.24.1.51 0 .64-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z"
      />
    </svg>
  );
}
