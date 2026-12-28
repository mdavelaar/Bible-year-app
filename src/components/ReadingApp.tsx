"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatLocalLong, localISODate } from "@/lib/dates";
import { PLAN_ENTRIES, PLAN_YEAR, entryForDate, type PlanEntry, type Track } from "@/lib/plan";
import {
  backupPayload,
  loadProgress,
  parseBackup,
  requestPersistentStorage,
  saveProgress,
  type Checks,
} from "@/lib/progress-store";
import { readingEsvUrl } from "@/lib/reference";
import { DailyReminder } from "@/components/DailyReminder";

type View = "today" | "catchup" | "year";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function emptyChecks(): { ot: boolean; nt: boolean } {
  return { ot: false, nt: false };
}

export function ReadingApp() {
  const [view, setView] = useState<View>("today");
  const [today, setToday] = useState(() => localISODate());
  const [checks, setChecks] = useState<Checks>({});
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [openMonth, setOpenMonth] = useState<number>(() => {
    const now = localISODate();
    if (now < `${PLAN_YEAR}-01-01`) return 1;
    if (now > `${PLAN_YEAR}-12-31`) return 12;
    return Number(now.slice(5, 7));
  });
  const restoreInput = useRef<HTMLInputElement>(null);
  const checksRef = useRef<Checks>({});

  const load = useCallback(async () => {
    const loaded = await loadProgress();
    checksRef.current = loaded;
    setChecks(loaded);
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
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        refreshDate();
        load().catch(() => undefined);
      }
    };
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get("view");
    if (viewParam === "today" || viewParam === "catchup" || viewParam === "year") {
      setView(viewParam);
    }
    const onWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === "OPEN_TODAY") setView("today");
    };
    window.addEventListener("focus", refreshDate);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    const timer = window.setInterval(refreshDate, 60_000);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refreshDate);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
      window.clearInterval(timer);
    };
  }, [load]);

  const totals = useMemo(() => {
    let done = 0;
    for (const entry of PLAN_ENTRIES) {
      const state = checks[entry.id] ?? emptyChecks();
      if (state.ot) done += 1;
      if (state.nt) done += 1;
    }
    return { done, total: PLAN_ENTRIES.length * 2 };
  }, [checks]);

  const todayEntry = entryForDate(PLAN_ENTRIES, today);
  const beforePlan = today < `${PLAN_YEAR}-01-01`;
  const afterPlan = today > `${PLAN_YEAR}-12-31`;

  const catchUp = useMemo(() => {
    return PLAN_ENTRIES.filter((entry) => {
      if (entry.endDate >= today) return false;
      const state = checks[entry.id] ?? emptyChecks();
      return !state.ot || !state.nt;
    });
  }, [checks, today]);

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
      await saveProgress(nextChecks);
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

  function downloadBackup() {
    const blob = new Blob([backupPayload(checks)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "bible-year-progress.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function restoreBackup(file: File) {
    setError("");
    try {
      const nextChecks = parseBackup(await file.text());
      if (!window.confirm("Replace the progress saved on this device with this backup?")) return;
      await saveProgress(nextChecks);
      checksRef.current = nextChecks;
      setChecks(nextChecks);
    } catch {
      setError("That backup could not be restored.");
    }
  }

  const percent = totals.total === 0 ? 0 : (totals.done / totals.total) * 100;
  const percentLabel = totals.done === 0 ? "0%" : `${percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Bible in a Year {PLAN_YEAR}</p>
          <h1>{titleFor(view, today)}</h1>
        </div>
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

      {view === "year" ? (
        <>
          <p className="backup-line">
            Progress stays on this device.
            <button type="button" onClick={downloadBackup}>Back up</button>
            <button type="button" onClick={() => restoreInput.current?.click()}>Restore</button>
            <input
              ref={restoreInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) restoreBackup(file).catch(() => undefined);
              }}
            />
          </p>
          <DailyReminder />
        </>
      ) : null}

      {!ready ? <p className="help">Loading your progress…</p> : null}

      {view === "today" ? (
        <TodayView
          today={today}
          beforePlan={beforePlan}
          afterPlan={afterPlan}
          entry={todayEntry}
          firstEntry={PLAN_ENTRIES[0]}
          checks={checks}
          onToggle={toggle}
        />
      ) : null}

      {view === "catchup" ? (
        <CatchUpView entries={catchUp} checks={checks} onToggle={toggle} />
      ) : null}

      {view === "year" ? (
        <YearView
          checks={checks}
          openMonth={openMonth}
          onOpenMonth={setOpenMonth}
          onToggle={toggle}
        />
      ) : null}

      <p className="status-line" role="status">{error}</p>

      <nav className="bottom-nav" aria-label="Main">
        {(
          [
            ["today", "Today"],
            ["catchup", "Catch up"],
            ["year", "Year"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function titleFor(view: View, today: string): string {
  if (view === "catchup") return "Catch up";
  if (view === "year") return "The year";
  if (today < `${PLAN_YEAR}-01-01`) return "Coming soon";
  if (today > `${PLAN_YEAR}-12-31`) return "Year complete";
  return formatLocalLong(new Date(`${today}T12:00:00`));
}

function TodayView({
  today,
  beforePlan,
  afterPlan,
  entry,
  firstEntry,
  checks,
  onToggle,
}: {
  today: string;
  beforePlan: boolean;
  afterPlan: boolean;
  entry: PlanEntry | undefined;
  firstEntry: PlanEntry;
  checks: Checks;
  onToggle: (entryId: string, track: Track) => void;
}) {
  if (beforePlan) {
    return (
      <>
        <section className="notice">
          <p>The plan starts Friday, January 1, 2027.</p>
          <p>You can look ahead now. Today is {formatLocalLong(new Date(`${today}T12:00:00`))}, {today.slice(0, 4)}.</p>
        </section>
        <p className="section-title">First readings</p>
        <EntryReadings entry={firstEntry} checks={checks} onToggle={onToggle} />
      </>
    );
  }

  if (afterPlan) {
    return (
      <section className="notice">
        <p>The 2027 readings are finished.</p>
        <p>Use Catch up for anything still open, or Year to look back.</p>
      </section>
    );
  }

  if (!entry) {
    return (
      <section className="notice">
        <p>No reading is listed for today.</p>
      </section>
    );
  }

  return (
    <>
      <p className="section-title">{entry.kind === "weekend" ? entry.label : "Today’s readings"}</p>
      <EntryReadings entry={entry} checks={checks} onToggle={onToggle} />
    </>
  );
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
  return (
    <>
      <ReadingCard
        label="Old Testament"
        passage={entry.ot.label}
        query={entry.ot.query}
        done={state.ot}
        onToggle={() => onToggle(entry.id, "ot")}
      />
      <ReadingCard
        label="New Testament"
        passage={entry.nt.label}
        query={entry.nt.query}
        done={state.nt}
        onToggle={() => onToggle(entry.id, "nt")}
      />
    </>
  );
}

function ReadingCard({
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
    <article className={`reading-card${done ? " done" : ""}`}>
      <div>
        <p className="track-label">{label}</p>
        <a
          className="passage-link"
          href={readingEsvUrl(query)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {passage}
          <span>Open in ESV</span>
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
    </article>
  );
}

function CatchUpView({
  entries,
  checks,
  onToggle,
}: {
  entries: PlanEntry[];
  checks: Checks;
  onToggle: (entryId: string, track: Track) => void;
}) {
  if (entries.length === 0) {
    return <div className="panel empty">Nothing is waiting. Past readings are checked off.</div>;
  }

  return (
    <div className="panel">
      {entries.map((entry) => {
        const state = checks[entry.id] ?? emptyChecks();
        return (
          <div className="catch-item" key={entry.id}>
            <p className="item-date">{entry.label}</p>
            {!state.ot ? (
              <MiniRow
                passage={entry.ot.label}
                query={entry.ot.query}
                done={false}
                onToggle={() => onToggle(entry.id, "ot")}
              />
            ) : null}
            {!state.nt ? (
              <MiniRow
                passage={entry.nt.label}
                query={entry.nt.query}
                done={false}
                onToggle={() => onToggle(entry.id, "nt")}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function YearView({
  checks,
  openMonth,
  onOpenMonth,
  onToggle,
}: {
  checks: Checks;
  openMonth: number;
  onOpenMonth: (month: number) => void;
  onToggle: (entryId: string, track: Track) => void;
}) {
  return (
    <>
      {MONTHS.map((name, index) => {
        const month = index + 1;
        const entries = PLAN_ENTRIES.filter((entry) => entry.month === month);
        const doneCount = entries.reduce((sum, entry) => {
          const state = checks[entry.id] ?? emptyChecks();
          return sum + (state.ot ? 1 : 0) + (state.nt ? 1 : 0);
        }, 0);
        const open = openMonth === month;
        return (
          <section className="month-block" key={name}>
            <button
              type="button"
              className="month-head"
              aria-expanded={open}
              onClick={() => onOpenMonth(open ? 0 : month)}
            >
              <strong>{name}</strong>
              <span>{doneCount} of {entries.length * 2}</span>
            </button>
            {open
              ? entries.map((entry) => {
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
        <span>Open in ESV</span>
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
