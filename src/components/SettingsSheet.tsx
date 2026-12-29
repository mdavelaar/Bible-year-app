"use client";

import { useEffect, useRef } from "react";
import { DailyReminder } from "@/components/DailyReminder";
import type { AppearanceMode } from "@/lib/appearance";
import type { NextReadingSync, ReminderPrefs } from "@/lib/push";

export function SettingsSheet({
  open,
  startDate,
  appearance,
  reading,
  onClose,
  onStartDateChange,
  onStartToday,
  onAppearanceChange,
  onBackup,
  onRestore,
  onClearProgress,
  onPrefsChange,
}: {
  open: boolean;
  startDate: string;
  appearance: AppearanceMode;
  reading: NextReadingSync;
  onClose: () => void;
  onStartDateChange: (value: string) => void;
  onStartToday: () => void;
  onAppearanceChange: (mode: AppearanceMode) => void;
  onBackup: () => void;
  onRestore: (file: File) => void;
  onClearProgress: () => void;
  onPrefsChange: (prefs: ReminderPrefs) => void;
}) {
  const restoreInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div
        className="settings-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="settings-head">
          <h2 id="settings-title">Settings</h2>
          <button type="button" className="settings-close" onClick={onClose}>
            Done
          </button>
        </div>

        <section className="settings-block">
          <p className="section-title settings-label">Start Date</p>
          <div className="settings-date-row">
            <label className="settings-date">
              <span className="sr-only">Plan start date</span>
              <input
                type="date"
                value={startDate}
                onChange={(event) => {
                  if (event.target.value) onStartDateChange(event.target.value);
                }}
              />
            </label>
            <button type="button" className="settings-today-btn" onClick={onStartToday}>
              Start today
            </button>
          </div>
          <p className="help reminder-help">
            Readings follow this date, with Saturday and Sunday sharing one weekend reading.
          </p>
        </section>

        <section className="settings-block">
          <p className="section-title settings-label">Appearance</p>
          <div className="appearance-options" role="group" aria-label="Appearance">
            {(
              [
                ["auto", "Automatic"],
                ["light", "Light"],
                ["dark", "Dark"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={appearance === mode}
                onClick={() => onAppearanceChange(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <DailyReminder reading={reading} onPrefsChange={onPrefsChange} />

        <section className="settings-block">
          <p className="section-title settings-label">Reading in the ESV app</p>
          <p className="help reminder-help">
            Readings open in the free ESV Bible app if it’s installed, or on esv.org if it isn’t.
          </p>
          <a
            className="settings-action-btn esv-app-link"
            href="https://apps.apple.com/us/app/esv-bible/id361797273"
            target="_blank"
            rel="noopener noreferrer"
          >
            Get the ESV app
          </a>
        </section>

        <section className="settings-block">
          <p className="section-title settings-label">Back up / Restore</p>
          <p className="help reminder-help">Progress stays on this device.</p>
          <div className="settings-actions">
            <button type="button" className="settings-action-btn" onClick={onBackup}>Back up</button>
            <button type="button" className="settings-action-btn" onClick={() => restoreInput.current?.click()}>Restore</button>
          </div>
          <input
            ref={restoreInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onRestore(file);
            }}
          />
        </section>

        <section className="settings-block">
          <button type="button" className="settings-danger" onClick={onClearProgress}>
            Reset reading progress
          </button>
        </section>
      </div>
    </div>
  );
}
