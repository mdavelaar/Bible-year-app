import { subscriptionRecordChanged, type StoredSubscription } from "../src/subscription-record";

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

const stored: StoredSubscription = {
  endpoint: "https://example.test/push/1",
  keys: { p256dh: "abc", auth: "def" },
  hour: 7,
  minute: 0,
  timezone: "America/Chicago",
  nextReading: "Genesis 1–5 · Matthew 1–2",
  complete: false,
};

const raw = JSON.stringify(stored);
assert(!subscriptionRecordChanged(raw, stored), "Identical records should skip the KV write.");

const reordered = JSON.stringify({
  complete: false,
  timezone: stored.timezone,
  nextReading: stored.nextReading,
  minute: stored.minute,
  hour: stored.hour,
  keys: stored.keys,
  endpoint: stored.endpoint,
});
assert(
  !subscriptionRecordChanged(reordered, stored),
  "Key order differences should not count as a changed subscription.",
);

assert(
  subscriptionRecordChanged(raw, { ...stored, hour: 8 }),
  "A reminder time change should write.",
);
assert(
  subscriptionRecordChanged(raw, { ...stored, nextReading: "Exodus 5–6 · Matthew 17" }),
  "A next-reading change should write.",
);
assert(subscriptionRecordChanged(null, stored), "A missing record should write.");
assert(subscriptionRecordChanged("{", stored), "Unreadable records should write.");

const legacy = JSON.stringify({
  endpoint: stored.endpoint,
  keys: stored.keys,
  hour: stored.hour,
  minute: stored.minute,
  timezone: stored.timezone,
});
assert(
  subscriptionRecordChanged(legacy, stored),
  "Older records missing next-reading fields should update once.",
);

console.log("Subscription record comparisons look correct.");
