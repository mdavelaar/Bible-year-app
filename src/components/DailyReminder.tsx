"use client";

import { useEffect, useMemo, useState } from "react";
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
  type ReminderPrefs,
} from "@/lib/push";

function timeValue(prefs: ReminderPrefs): string {
  return `${String(prefs.hour).padStart(2, "0")}:${String(prefs.minute).padStart(2, "0")}`;
}

export function DailyReminder() {
  const [prefs, setPrefs] = useState<ReminderPrefs>(defaultReminderPrefs);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [iosNeedsHomeScreen, setIosNeedsHomeScreen] = useState(false);
  const configured = pushConfigured();
  const times = useMemo(() => reminderTimeOptions(), []);

  useEffect(() => {
    const loaded = loadReminderPrefs();
    loaded.timezone = detectedTimeZone();
    setPrefs(loaded);
    setIosNeedsHomeScreen(isIosDevice() && !isStandaloneDisplay());
    currentPushSubscription()
      .then((subscription) => {
        if (subscription) {
          const next = { ...loaded, enabled: true };
          setPrefs(next);
          saveReminderPrefs(next);
        }
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  async function update(next: ReminderPrefs, subscribe: boolean) {
    setBusy(true);
    setMessage("");
    try {
      if (subscribe) {
        await subscribeToPush(next);
        next = { ...next, enabled: true };
      } else if (!next.enabled) {
        await unsubscribeFromPush();
      }
      saveReminderPrefs(next);
      setPrefs(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The reminder could not be updated.");
      const reverted = { ...next, enabled: false };
      saveReminderPrefs(reverted);
      setPrefs(reverted);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="reminder-card" aria-label="Daily Reminder">
      <div className="reminder-head">
        <div>
          <p className="section-title reminder-title">Daily Reminder</p>
          <p className="help reminder-help">A morning notice with that day’s passages.</p>
        </div>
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

      <p className="help reminder-help">Timezone: {prefs.timezone}</p>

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
