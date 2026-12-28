export const REMINDER_STORAGE_KEY = "bible-year-reminder";

export type ReminderPrefs = {
  enabled: boolean;
  hour: number;
  minute: number;
  timezone: string;
};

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
      timezone:
        typeof parsed.timezone === "string" && parsed.timezone
          ? parsed.timezone
          : fallback.timezone,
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

export async function subscribeToPush(prefs: ReminderPrefs): Promise<void> {
  if (!pushConfigured()) {
    throw new Error("Daily reminder setup is pending.");
  }
  if (!("Notification" in window) || !("PushManager" in window)) {
    throw new Error("This browser does not support push notifications.");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notifications are blocked for this app.");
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

  const response = await fetch(`${pushWorkerUrl()}/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      hour: prefs.hour,
      minute: prefs.minute,
      timezone: prefs.timezone,
    }),
  });

  if (!response.ok) {
    throw new Error("The reminder could not be saved.");
  }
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
