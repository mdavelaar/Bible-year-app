"use client";

import { useEffect, useRef } from "react";
import { DailyReminder } from "@/components/DailyReminder";
import { DEFAULT_START_DATE } from "@/lib/schedule";
import type { NextReadingSync, ReminderPrefs } from "@/lib/push";

export function SettingsSheet({
  open,
  startDate,
  reading,
  onClose,
  onStartDateChange,
  onResetStartDate,
  onBackup,
  onRestore,
  onClearProgress,
  onPrefsChange,
}: {
  open: boolean;
  startDate: string;
  reading: NextReadingSync;
  onClose: () => void;
  onStartDateChange: (value: string) => void;
  onResetStartDate: () => void;
  onBackup: () => void;
  onRestore: (file: File) => void;
  onClearProgress: () => void;
  onPrefsChange: (prefs: ReminderPrefs) => void;
}) {
  const restoreInput = useRef<HTMLInputElement>(null);
  const customized = startDate !== DEFAULT_START_DATE;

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
          <p className="help reminder-help">
            Readings follow this date, with Saturday and Sunday sharing one weekend reading.
          </p>
          {customized ? (
            <button type="button" className="settings-reset" onClick={onResetStartDate}>
              Reset to January 1, 2027
            </button>
          ) : null}
        </section>

        <DailyReminder reading={reading} onPrefsChange={onPrefsChange} />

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
            Clear progress
          </button>
        </section>
      </div>
    </div>
  );
}
