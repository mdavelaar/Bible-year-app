"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  currentPushSubscription,
  defaultReminderPrefs,
  detectedTimeZone,
  isIosDevice,
  isStandaloneDisplay,
  loadReminderPrefs,
  pushConfigured,
  reminderTimeOptions,
  saveReminderPrefs,
  subscribeToPush,
  unsubscribeFromPush,
  type NextReadingSync,
  type ReminderPrefs,
} from "@/lib/push";

function timeValue(prefs: ReminderPrefs): string {
  return `${String(prefs.hour).padStart(2, "0")}:${String(prefs.minute).padStart(2, "0")}`;
}

export function DailyReminder({
  reading,
  onPrefsChange,
}: {
  reading: NextReadingSync;
  onPrefsChange?: (prefs: ReminderPrefs) => void;
}) {
  const [prefs, setPrefs] = useState<ReminderPrefs>(defaultReminderPrefs);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [iosNeedsHomeScreen, setIosNeedsHomeScreen] = useState(false);
  const configured = pushConfigured();
  const times = useMemo(() => reminderTimeOptions(), []);
  const onPrefsChangeRef = useRef(onPrefsChange);
  onPrefsChangeRef.current = onPrefsChange;

  useEffect(() => {
    const loaded = loadReminderPrefs();
    loaded.timezone = detectedTimeZone();
    setPrefs(loaded);
    saveReminderPrefs(loaded);
    onPrefsChangeRef.current?.(loaded);
    setIosNeedsHomeScreen(isIosDevice() && !isStandaloneDisplay());
    currentPushSubscription()
      .then((subscription) => {
        if (subscription) {
          const next = { ...loaded, enabled: true, timezone: detectedTimeZone() };
          setPrefs(next);
          saveReminderPrefs(next);
          onPrefsChangeRef.current?.(next);
        }
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  async function update(next: ReminderPrefs, subscribe: boolean) {
    setBusy(true);
    setMessage("");
    next = { ...next, timezone: detectedTimeZone() };
    try {
      if (subscribe) {
        try {
          await subscribeToPush(next, reading);
        } catch (error) {
          const subscription = await currentPushSubscription();
          if (!subscription) throw error;
          // The phone already has a push subscription. Keep the checkbox on and
          // let the quiet background sync retry the Worker save.
        }
        next = { ...next, enabled: true };
      } else if (!next.enabled) {
        await unsubscribeFromPush();
      }
      saveReminderPrefs(next);
      setPrefs(next);
      onPrefsChange?.(next);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setMessage(
        !message || message === "Load failed" || message === "Failed to fetch"
          ? "The reminder could not be updated."
          : message,
      );
      const reverted = { ...next, enabled: false };
      saveReminderPrefs(reverted);
      setPrefs(reverted);
      onPrefsChange?.(reverted);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="reminder-card" aria-label="Daily Reminder">
      <div className="reminder-head">
        <p className="section-title reminder-title">Daily Reminder</p>
        <label className="reminder-toggle">
          <span className="sr-only">Daily reminder</span>
          <input
            type="checkbox"
            checked={prefs.enabled}
            disabled={!ready || busy || !configured || iosNeedsHomeScreen}
            onChange={(event) => {
              const enabled = event.target.checked;
              const next = { ...prefs, enabled, timezone: detectedTimeZone() };
              update(next, enabled).catch(() => undefined);
            }}
          />
        </label>
      </div>

      <label className="reminder-time">
        Time
        <select
          value={timeValue(prefs)}
          disabled={!ready || busy || !configured}
          onChange={(event) => {
            const [hourText, minuteText] = event.target.value.split(":");
            const next = {
              ...prefs,
              hour: Number(hourText),
              minute: Number(minuteText),
              timezone: detectedTimeZone(),
            };
            update(next, next.enabled).catch(() => undefined);
          }}
        >
          {times.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {!configured ? (
        <p className="help reminder-help">Daily reminder setup is pending.</p>
      ) : null}

      {iosNeedsHomeScreen ? (
        <p className="help reminder-help">
          On iPhone, tap Share → Add to Home Screen first, then enable reminders from the Home Screen app.
        </p>
      ) : null}

      {message ? <p className="status-line reminder-status">{message}</p> : null}
    </section>
  );
}
