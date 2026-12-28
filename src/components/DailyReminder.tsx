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
  requestReminderPermission,
  saveReminderPrefs,
  subscribeToPush,
  unsubscribeFromPush,
  type NextReadingSync,
  type ReminderPrefs,
} from "@/lib/push";

function timeValue(prefs: ReminderPrefs): string {
  return `${String(prefs.hour).padStart(2, "0")}:${String(prefs.minute).padStart(2, "0")}`;
}

function friendlyReminderError(error: unknown, turningOn: boolean): string {
  const message = error instanceof Error ? error.message : "";
  if (message === "Notifications are blocked for this app.") return message;
  if (message === "This browser does not support push notifications.") return message;
  if (message === "Daily reminder setup is pending.") return message;
  return turningOn
    ? "Couldn’t turn on reminders. Check your connection and try again."
    : "Couldn’t turn off reminders. Check your connection and try again.";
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
  const [pending, setPending] = useState<"on" | "off" | null>(null);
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

  async function finishToggle(
    next: ReminderPrefs,
    subscribe: boolean,
    permission: Promise<void> | null,
  ) {
    try {
      if (subscribe) {
        if (permission) await permission;
        try {
          await subscribeToPush(next, reading, { attempts: 1 });
        } catch (error) {
          const subscription = await currentPushSubscription();
          if (!subscription) throw error;
        }
        next = { ...next, enabled: true };
      } else if (!next.enabled) {
        await unsubscribeFromPush();
      }
      saveReminderPrefs(next);
      setPrefs(next);
      onPrefsChange?.(next);
      setMessage("");
    } catch (error) {
      setMessage(friendlyReminderError(error, subscribe));
      const reverted = { ...next, enabled: subscribe ? false : true };
      saveReminderPrefs(reverted);
      setPrefs(reverted);
      onPrefsChange?.(reverted);
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  function startToggle(enabled: boolean) {
    if (busy) return;
    const next = { ...prefs, enabled, timezone: detectedTimeZone() };
    setBusy(true);
    setPending(enabled ? "on" : "off");
    setMessage("");
    setPrefs(next);
    const permission = enabled ? requestReminderPermission() : null;
    finishToggle(next, enabled, permission).catch(() => undefined);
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
            onChange={(event) => startToggle(event.target.checked)}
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
            setPrefs(next);
            saveReminderPrefs(next);
            if (next.enabled) onPrefsChange?.(next);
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

      {pending ? (
        <p className="reminder-status pending" role="status">
          {pending === "on" ? "Turning on…" : "Turning off…"}
        </p>
      ) : null}

      {message ? <p className="status-line reminder-status">{message}</p> : null}
    </section>
  );
}
