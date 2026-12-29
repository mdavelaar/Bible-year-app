import type { PushSubscriptionKeys } from "./webpush";

export type StoredSubscription = {
  endpoint: string;
  keys: PushSubscriptionKeys;
  hour: number;
  minute: number;
  timezone: string;
  lastSentDate?: string;
  nextReading?: string;
  complete?: boolean;
};

export function subscriptionRecordChanged(
  existingRaw: string | null,
  next: StoredSubscription,
): boolean {
  if (!existingRaw) return true;
  try {
    const previous = JSON.parse(existingRaw) as StoredSubscription;
    return (
      previous.endpoint !== next.endpoint ||
      previous.keys?.p256dh !== next.keys.p256dh ||
      previous.keys?.auth !== next.keys.auth ||
      previous.hour !== next.hour ||
      previous.minute !== next.minute ||
      previous.timezone !== next.timezone ||
      (previous.nextReading ?? "") !== (next.nextReading ?? "") ||
      Boolean(previous.complete) !== Boolean(next.complete) ||
      (previous.lastSentDate ?? "") !== (next.lastSentDate ?? "")
    );
  } catch {
    return true;
  }
}
