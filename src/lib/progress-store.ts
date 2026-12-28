import { PLAN_BY_ID } from "./plan";
import {
  defaultSchedule,
  sanitizeSchedule,
  type ScheduleState,
} from "./schedule";

export type TrackChecks = { ot: boolean; nt: boolean };
export type Checks = Record<string, TrackChecks>;

export type AppProgress = {
  checks: Checks;
  schedule: ScheduleState;
};

const STORAGE_KEY = "bible-year-2027-progress";
const DB_NAME = "bible-year";
const DB_STORE = "progress";
const DB_RECORD = "checks";

type StoredProgress = {
  version: 1 | 2;
  updatedAt: string;
  checks: Checks;
  schedule: ScheduleState;
};

function emptyChecks(): Checks {
  return {};
}

export function emptyProgress(): AppProgress {
  return { checks: emptyChecks(), schedule: defaultSchedule() };
}

export function sanitizeChecks(raw: unknown): Checks {
  if (!raw || typeof raw !== "object") return emptyChecks();
  const checks: Checks = {};
  for (const [entryId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!PLAN_BY_ID.has(entryId) || !value || typeof value !== "object") continue;
    const row = value as { ot?: unknown; nt?: unknown };
    const ot = row.ot === true;
    const nt = row.nt === true;
    if (!ot && !nt) continue;
    checks[entryId] = { ot, nt };
  }
  return checks;
}

function parseStored(raw: string | null): StoredProgress | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredProgress> & { schedule?: unknown };
    if (!parsed || typeof parsed !== "object") return null;
    return {
      version: parsed.schedule ? 2 : 1,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
      checks: sanitizeChecks(parsed.checks),
      schedule: parsed.schedule ? sanitizeSchedule(parsed.schedule) : defaultSchedule(),
    };
  } catch {
    return null;
  }
}

function readLocal(): StoredProgress | null {
  try {
    return parseStored(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeLocal(stored: StoredProgress): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB unavailable"));
  });
}

async function readIndexed(): Promise<StoredProgress | null> {
  if (!window.indexedDB) return null;
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const request = tx.objectStore(DB_STORE).get(DB_RECORD);
      request.onsuccess = () => {
        const value = request.result;
        if (!value) {
          resolve(null);
          return;
        }
        resolve(parseStored(typeof value === "string" ? value : JSON.stringify(value)));
      };
      request.onerror = () => reject(request.error ?? new Error("IndexedDB read failed"));
    });
  } finally {
    db.close();
  }
}

async function writeIndexed(stored: StoredProgress): Promise<void> {
  if (!window.indexedDB) return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(stored, DB_RECORD);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    });
  } finally {
    db.close();
  }
}

function newer(a: StoredProgress | null, b: StoredProgress | null): StoredProgress | null {
  if (!a) return b;
  if (!b) return a;
  return a.updatedAt >= b.updatedAt ? a : b;
}

export async function requestPersistentStorage(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Persistence is best-effort. Local copies still save without it.
  }
}

export async function loadProgress(): Promise<AppProgress> {
  const local = readLocal();
  let indexed: StoredProgress | null = null;
  try {
    indexed = await readIndexed();
  } catch {
    indexed = null;
  }
  const chosen = newer(local, indexed);
  if (!chosen) return emptyProgress();
  if (!local || local.updatedAt !== chosen.updatedAt) {
    try {
      writeLocal(chosen);
    } catch {
      // IndexedDB still holds the copy.
    }
  }
  if (!indexed || indexed.updatedAt !== chosen.updatedAt) {
    await writeIndexed(chosen).catch(() => undefined);
  }
  return { checks: chosen.checks, schedule: chosen.schedule };
}

export async function saveProgress(progress: AppProgress): Promise<void> {
  const stored: StoredProgress = {
    version: 2,
    updatedAt: new Date().toISOString(),
    checks: sanitizeChecks(progress.checks),
    schedule: sanitizeSchedule(progress.schedule),
  };
  let localOk = false;
  let indexedOk = false;
  try {
    writeLocal(stored);
    localOk = true;
  } catch {
    localOk = false;
  }
  try {
    await writeIndexed(stored);
    indexedOk = true;
  } catch {
    indexedOk = false;
  }
  if (!localOk && !indexedOk) {
    throw new Error("Progress could not be saved on this device");
  }
}

export function backupPayload(progress: AppProgress): string {
  return JSON.stringify(
    {
      app: "bible-year",
      version: 2,
      exportedAt: new Date().toISOString(),
      checks: sanitizeChecks(progress.checks),
      schedule: sanitizeSchedule(progress.schedule),
    },
    null,
    2,
  );
}

export function parseBackup(text: string): { checks: Checks; schedule: ScheduleState | null } {
  const parsed = JSON.parse(text) as { app?: unknown; checks?: unknown; schedule?: unknown };
  if (!parsed || typeof parsed !== "object" || parsed.app !== "bible-year") {
    throw new Error("That file is not a Bible Year backup");
  }
  return {
    checks: sanitizeChecks(parsed.checks),
    schedule: parsed.schedule ? sanitizeSchedule(parsed.schedule) : null,
  };
}
