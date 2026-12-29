import {
  nextReminderSyncBackoffMs,
  reminderSyncFingerprint,
} from "../src/lib/push";

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

const body = {
  endpoint: "https://example.test/push/1",
  keys: { p256dh: "abc", auth: "def" },
  hour: 7,
  minute: 0,
  timezone: "America/Chicago",
  nextReading: "Genesis 1–5 · Matthew 1–2",
  complete: false,
};

const sameFieldsDifferentKeyOrder = {
  complete: false,
  timezone: "America/Chicago",
  minute: 0,
  hour: 7,
  nextReading: "Genesis 1–5 · Matthew 1–2",
  keys: { auth: "def", p256dh: "abc" },
  endpoint: "https://example.test/push/1",
};

assert(
  reminderSyncFingerprint(body) === reminderSyncFingerprint(sameFieldsDifferentKeyOrder),
  "Fingerprint should ignore key order and treat equivalent payloads as the same.",
);

assert(
  reminderSyncFingerprint(body) !==
    reminderSyncFingerprint({ ...body, nextReading: "Genesis 6–9 · Matthew 3–4" }),
  "Fingerprint should change when the next unread reading changes.",
);

assert(
  reminderSyncFingerprint({ ...body, complete: true, nextReading: "ignored" }) ===
    reminderSyncFingerprint({ ...body, complete: true, nextReading: "" }),
  "Completed plans should fingerprint as an empty next reading.",
);

assert(nextReminderSyncBackoffMs(0) === 0, "No failures should not back off.");
assert(nextReminderSyncBackoffMs(1) === 2_000, "First failure should wait 2 seconds.");
assert(nextReminderSyncBackoffMs(2) === 4_000, "Second failure should wait 4 seconds.");
assert(nextReminderSyncBackoffMs(3) === 8_000, "Third failure should wait 8 seconds.");
assert(nextReminderSyncBackoffMs(10) === 60_000, "Backoff should cap at 60 seconds.");

console.log("Reminder sync helpers look correct.");
