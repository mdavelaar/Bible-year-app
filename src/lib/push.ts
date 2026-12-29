export const REMINDER_STORAGE_KEY = "bible-year-reminder";
export const REMINDER_SYNC_KEY = "bible-year-reminder-sync";
const REMINDER_SYNCED_KEY = "bible-year-reminder-synced";

export type ReminderPrefs = {
  enabled: boolean;
  hour: number;
  minute: number;
  timezone: string;
};

export type NextReadingSync = {
  nextReading: string;
  complete: boolean;
};

export type PushSyncResult = {
  retryAfterMs: number | null;
};

type SubscriptionSyncBody = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  hour: number;
  minute: number;
  timezone: string;
  nextReading?: string;
  complete: boolean;
};

const SYNC_BACKOFF_START_MS = 2_000;
const SYNC_BACKOFF_MAX_MS = 60_000;

let syncFailures = 0;
let nextRetryAt = 0;
let lastFailedFingerprint = "";
let syncQueue: Promise<unknown> = Promise.resolve();

export function pushWorkerUrl(): string {
  return (process.env.NEXT_PUBLIC_PUSH_WORKER_URL ?? "").trim().replace(/\/+$/, "");
}

export function vapidPublicKey(): string {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim();
}

export function pushConfigured(): boolean {
  return Boolean(pushWorkerUrl() && vapidPublicKey());
}

export function detectedTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function defaultReminderPrefs(): ReminderPrefs {
  return {
    enabled: false,
    hour: 7,
    minute: 0,
    timezone: detectedTimeZone(),
  };
}

export function loadReminderPrefs(): ReminderPrefs {
  const fallback = defaultReminderPrefs();
  try {
    const raw = localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ReminderPrefs>;
    const hour = Number(parsed.hour);
    const minute = Number(parsed.minute);
    return {
      enabled: Boolean(parsed.enabled),
      hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 7,
      minute: Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : 0,
      timezone: detectedTimeZone(),
    };
  } catch {
    return fallback;
  }
}

export function saveReminderPrefs(prefs: ReminderPrefs): void {
  localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(prefs));
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua);
  const iPadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return iOS || iPadOs;
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const media = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = "standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return media || iosStandalone;
}

export function reminderTimeOptions(): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [];
  for (let hour = 0; hour < 24; hour += 1) {
    for (const minute of [0, 15, 30, 45]) {
      const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      const date = new Date();
      date.setHours(hour, minute, 0, 0);
      options.push({
        value,
        label: date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
      });
    }
  }
  return options;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("This browser cannot register a service worker.");
  }
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  const { BASE_PATH } = await import("@/lib/base-path");
  return navigator.serviceWorker.register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` });
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

export async function requestReminderPermission(): Promise<void> {
  if (!("Notification" in window) || !("PushManager" in window)) {
    throw new Error("This browser does not support push notifications.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notifications are blocked for this app.");
  }
}

export async function subscribeToPush(
  prefs: ReminderPrefs,
  reading?: NextReadingSync,
  options?: { attempts?: number },
): Promise<void> {
  if (!pushConfigured()) {
    throw new Error("Daily reminder setup is pending.");
  }
  if (!("Notification" in window) || !("PushManager" in window)) {
    throw new Error("This browser does not support push notifications.");
  }
  if (Notification.permission !== "granted") {
    await requestReminderPermission();
  }

  const registration = await serviceWorkerRegistration();
  await navigator.serviceWorker.ready;

  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey()) as BufferSource,
    }));

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error("The push subscription was incomplete.");
  }

  await postSubscription(
    {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      hour: prefs.hour,
      minute: prefs.minute,
      timezone: detectedTimeZone(),
      nextReading: reading?.complete ? "" : reading?.nextReading,
      complete: Boolean(reading?.complete),
    },
    options?.attempts ?? 1,
  );
  resetSyncBackoff();
}

function reminderErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (!message || message === "Load failed" || message === "Failed to fetch") {
    return "Couldn’t turn on reminders. Check your connection and try again.";
  }
  return message;
}

async function postSubscription(body: SubscriptionSyncBody, attempts = 3): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(`${pushWorkerUrl()}/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        rememberSynced(body);
        return;
      }
      lastError = new Error("The reminder could not be saved.");
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  throw new Error(reminderErrorMessage(lastError));
}

export function reminderSyncFingerprint(body: SubscriptionSyncBody): string {
  return JSON.stringify({
    endpoint: body.endpoint,
    p256dh: body.keys.p256dh,
    auth: body.keys.auth,
    hour: body.hour,
    minute: body.minute,
    timezone: body.timezone,
    nextReading: body.complete ? "" : (body.nextReading ?? ""),
    complete: Boolean(body.complete),
  });
}

export function nextReminderSyncBackoffMs(failures: number): number {
  if (failures <= 0) return 0;
  return Math.min(SYNC_BACKOFF_MAX_MS, SYNC_BACKOFF_START_MS * 2 ** (failures - 1));
}

function resetSyncBackoff(): void {
  syncFailures = 0;
  nextRetryAt = 0;
  lastFailedFingerprint = "";
}

function noteSyncFailure(fingerprint: string): number {
  if (fingerprint !== lastFailedFingerprint) syncFailures = 0;
  lastFailedFingerprint = fingerprint;
  syncFailures += 1;
  const wait = nextReminderSyncBackoffMs(syncFailures);
  nextRetryAt = Date.now() + wait;
  return wait;
}

function rememberSynced(body: SubscriptionSyncBody): void {
  try {
    localStorage.setItem(REMINDER_SYNCED_KEY, reminderSyncFingerprint(body));
  } catch {
    // Best-effort; a later sync can still write.
  }
}

function alreadySynced(body: SubscriptionSyncBody): boolean {
  try {
    return localStorage.getItem(REMINDER_SYNCED_KEY) === reminderSyncFingerprint(body);
  } catch {
    return false;
  }
}

function markSyncPending(pending: boolean): void {
  try {
    if (pending) localStorage.setItem(REMINDER_SYNC_KEY, "pending");
    else localStorage.removeItem(REMINDER_SYNC_KEY);
  } catch {
    // Ignore storage failures; the next open can still try again.
  }
}

export function reminderSyncPending(): boolean {
  try {
    return localStorage.getItem(REMINDER_SYNC_KEY) === "pending";
  } catch {
    return false;
  }
}

async function syncPushSubscriptionNow(
  prefs: ReminderPrefs,
  reading: NextReadingSync,
): Promise<PushSyncResult> {
  if (!prefs.enabled || !pushConfigured()) {
    markSyncPending(false);
    resetSyncBackoff();
    return { retryAfterMs: null };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    markSyncPending(true);
    return { retryAfterMs: noteSyncFailure("offline") };
  }

  let fingerprint = "sync-failed";
  try {
    const subscription = await currentPushSubscription();
    if (!subscription) {
      markSyncPending(false);
      resetSyncBackoff();
      return { retryAfterMs: null };
    }
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      markSyncPending(true);
      return { retryAfterMs: noteSyncFailure("incomplete-subscription") };
    }

    const body: SubscriptionSyncBody = {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      hour: prefs.hour,
      minute: prefs.minute,
      timezone: detectedTimeZone(),
      nextReading: reading.complete ? "" : reading.nextReading,
      complete: reading.complete,
    };
    fingerprint = reminderSyncFingerprint(body);
    if (alreadySynced(body) && !reminderSyncPending()) {
      resetSyncBackoff();
      return { retryAfterMs: null };
    }
    if (fingerprint === lastFailedFingerprint && Date.now() < nextRetryAt) {
      return { retryAfterMs: Math.max(0, nextRetryAt - Date.now()) };
    }
    await postSubscription(body, 1);
    markSyncPending(false);
    resetSyncBackoff();
    return { retryAfterMs: null };
  } catch {
    markSyncPending(true);
    return { retryAfterMs: noteSyncFailure(fingerprint) };
  }
}

export function syncPushSubscription(
  prefs: ReminderPrefs,
  reading: NextReadingSync,
): Promise<PushSyncResult> {
  const run = syncQueue.then(() => syncPushSubscriptionNow(prefs, reading));
  syncQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function unsubscribeFromPush(): Promise<void> {
  const subscription = await currentPushSubscription();
  if (subscription && pushConfigured()) {
    await fetch(`${pushWorkerUrl()}/unsubscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => undefined);
  }
  if (subscription) {
    await subscription.unsubscribe().catch(() => undefined);
  }
}
