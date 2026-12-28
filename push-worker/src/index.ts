import readingsFile from "./readings-2027.json";
import { sendWebPush, type PushSubscriptionKeys, type VapidKeys } from "./webpush";

type ReminderReading = {
  title: string;
  ot: string;
  nt: string;
  kind: "day" | "weekend";
};

type ReadingsFile = {
  year: number;
  readings: Record<string, ReminderReading>;
};

type StoredSubscription = {
  endpoint: string;
  keys: PushSubscriptionKeys;
  hour: number;
  minute: number;
  timezone: string;
  lastSentDate?: string;
};

type SubscribeBody = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
  hour?: unknown;
  minute?: unknown;
  timezone?: unknown;
};

export interface Env {
  SUBSCRIPTIONS: KVNamespace;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
}

const READINGS = readingsFile as ReadingsFile;
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function validTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

async function subscriptionKey(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return `sub:${hex}`;
}

function parseSubscribe(body: SubscribeBody): StoredSubscription | string {
  if (typeof body.endpoint !== "string" || !isHttpsUrl(body.endpoint)) {
    return "A valid https push endpoint is required.";
  }
  if (typeof body.keys?.p256dh !== "string" || typeof body.keys?.auth !== "string") {
    return "Subscription keys are required.";
  }
  const hour = Number(body.hour);
  const minute = Number(body.minute);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return "Hour must be 0-23.";
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return "Minute must be 0-59.";
  if (typeof body.timezone !== "string" || !validTimeZone(body.timezone)) {
    return "A valid IANA timezone is required.";
  }
  return {
    endpoint: body.endpoint,
    keys: { p256dh: body.keys.p256dh, auth: body.keys.auth },
    hour,
    minute,
    timezone: body.timezone,
  };
}

function zonedParts(date: Date, timeZone: string): { date: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${lookup.year}-${lookup.month}-${lookup.day}`,
    hour: Number(lookup.hour),
    minute: Number(lookup.minute),
  };
}

function slot(minute: number): number {
  return Math.floor(minute / 15) * 15;
}

function reminderDue(subscription: StoredSubscription, now: Date): { due: boolean; localDate: string } {
  const local = zonedParts(now, subscription.timezone);
  const due =
    local.hour === subscription.hour &&
    slot(local.minute) === slot(subscription.minute) &&
    subscription.lastSentDate !== local.date;
  return { due, localDate: local.date };
}

function payloadForDate(localDate: string): string {
  const reading = READINGS.readings[localDate];
  if (!reading) {
    return JSON.stringify({
      title: "Bible Year",
      body: "Open today’s reading.",
      url: "./?view=today",
    });
  }
  return JSON.stringify({
    title: reading.title,
    body: `${reading.ot} · ${reading.nt}`,
    url: "./?view=today",
  });
}

function vapidFromEnv(env: Env): VapidKeys | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return null;
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT,
  };
}

async function listSubscriptions(env: Env): Promise<{ key: string; value: StoredSubscription }[]> {
  const found: { key: string; value: StoredSubscription }[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.SUBSCRIPTIONS.list({ cursor, prefix: "sub:" });
    for (const entry of page.keys) {
      const raw = await env.SUBSCRIPTIONS.get(entry.name);
      if (!raw) continue;
      try {
        found.push({ key: entry.name, value: JSON.parse(raw) as StoredSubscription });
      } catch {
        // Skip unreadable records.
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return found;
}

async function sendDueReminders(env: Env): Promise<void> {
  const vapid = vapidFromEnv(env);
  if (!vapid) return;

  const now = new Date();
  const subscriptions = await listSubscriptions(env);

  for (const item of subscriptions) {
    const { due, localDate } = reminderDue(item.value, now);
    if (!due) continue;

    try {
      const response = await sendWebPush(item.value, payloadForDate(localDate), vapid);
      if (response.status === 404 || response.status === 410) {
        await env.SUBSCRIPTIONS.delete(item.key);
        continue;
      }
      if (response.ok || response.status === 201) {
        await env.SUBSCRIPTIONS.put(
          item.key,
          JSON.stringify({ ...item.value, lastSentDate: localDate }),
        );
      }
    } catch {
      // Leave the subscription in place and try again on the next cron.
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, vapidConfigured: Boolean(vapidFromEnv(env)) });
    }

    if (request.method === "POST" && url.pathname === "/subscribe") {
      let body: SubscribeBody;
      try {
        body = (await request.json()) as SubscribeBody;
      } catch {
        return json({ error: "JSON body required." }, 400);
      }
      const parsed = parseSubscribe(body);
      if (typeof parsed === "string") return json({ error: parsed }, 400);
      const key = await subscriptionKey(parsed.endpoint);
      const existingRaw = await env.SUBSCRIPTIONS.get(key);
      let lastSentDate: string | undefined;
      if (existingRaw) {
        try {
          lastSentDate = (JSON.parse(existingRaw) as StoredSubscription).lastSentDate;
        } catch {
          lastSentDate = undefined;
        }
      }
      await env.SUBSCRIPTIONS.put(key, JSON.stringify({ ...parsed, lastSentDate }));
      return json({ ok: true });
    }

    if (request.method === "POST" && url.pathname === "/unsubscribe") {
      let body: { endpoint?: unknown };
      try {
        body = (await request.json()) as { endpoint?: unknown };
      } catch {
        return json({ error: "JSON body required." }, 400);
      }
      if (typeof body.endpoint !== "string" || !body.endpoint) {
        return json({ error: "endpoint is required." }, 400);
      }
      await env.SUBSCRIPTIONS.delete(await subscriptionKey(body.endpoint));
      return json({ ok: true });
    }

    return json({ error: "Not found." }, 404);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(sendDueReminders(env));
  },
};
