export function localISODate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatLocalLong(date = new Date(), includeYear = false): string {
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(includeYear ? { year: "numeric" } : {}),
  });
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addUtcDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayUtc(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}

export function formatIsoLong(iso: string, includeYear = true): string {
  return formatLocalLong(new Date(`${iso}T12:00:00`), includeYear);
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function formatMonthHeading(key: string, includeYear: boolean): string {
  const date = new Date(`${key}-01T12:00:00Z`);
  return date.toLocaleString("en-US", {
    month: "long",
    year: includeYear ? "numeric" : undefined,
    timeZone: "UTC",
  });
}
