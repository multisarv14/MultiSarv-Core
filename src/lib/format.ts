import { intlLocale, t } from "@/i18n";

/** Bhasha badalli ki navin formatter — locale pramane cache. */
function memo<T>(make: (locale: string) => T): () => T {
  let key = "";
  let value: T;
  return () => {
    const locale = intlLocale();
    if (locale !== key) {
      key = locale;
      value = make(locale);
    }
    return value;
  };
}

const inrFull = memo(
  (l) =>
    new Intl.NumberFormat(l, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }),
);

export const money = (n: number | null | undefined, currency = "INR") =>
  currency === "INR"
    ? inrFull().format(n ?? 0)
    : new Intl.NumberFormat(intlLocale(), { style: "currency", currency }).format(n ?? 0);

/** ₹1.2L / ₹3.4Cr — KPI cards sathi. */
export function moneyCompact(n: number | null | undefined): string {
  const v = n ?? 0;
  const abs = Math.abs(v);
  if (abs >= 1e7) return `₹${(v / 1e7).toFixed(abs >= 1e8 ? 0 : 1)}Cr`;
  if (abs >= 1e5) return `₹${(v / 1e5).toFixed(abs >= 1e6 ? 0 : 1)}L`;
  if (abs >= 1e3) return `₹${(v / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}K`;
  return `₹${Math.round(v)}`;
}

export const num = (n: number | null | undefined) => (n ?? 0).toLocaleString(intlLocale());

// Every Core date / time is shown in Indian Standard Time (IST), never UTC or the browser's zone.
const IST = "Asia/Kolkata";
// One date format everywhere: "13 Dec 2026" (2-digit day, short month, full year).
const dateFmt = memo((l) => new Intl.DateTimeFormat(l, { timeZone: IST, day: "2-digit", month: "short", year: "numeric" }));
const dateTimeFmt = memo(
  (l) => new Intl.DateTimeFormat(l, { timeZone: IST, day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }),
);
const dayFmt = memo((l) => new Intl.DateTimeFormat(l, { timeZone: IST, day: "2-digit", month: "short" }));


export const date = (d: Date | null | undefined) => (d ? dateFmt().format(d) : "—");
export const dateTime = (d: Date | null | undefined) => (d ? `${dateTimeFmt().format(d)} IST` : "—");
/** IST clock time, always English: "10:10 pm". */
export function clockIst(d: Date): string {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(d);
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ${get("dayPeriod").toLowerCase()}`;
}
/** "10:10 pm" for today (IST), otherwise "Thu 17 Dec, 11:30 pm". English on purpose — same text on web and in the app. */
export function clockOrDayIst(d: Date): string {
  const day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(x);
  if (day(d) === day(new Date())) return clockIst(d);
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: IST, weekday: "short", day: "numeric", month: "short" }).formatToParts(d);
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}, ${clockIst(d)}`;
}
/** Who-and-when stamp for comments and status history: "18 Dec, 10:06 AM" (IST, English — same text on web and in the app). */
export function stamp(d: Date | null | undefined): string {
  if (!d) return "—";
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: IST, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(d);
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? "";
  return `${get("day")} ${get("month")}, ${get("hour")}:${get("minute")} ${get("dayPeriod").toUpperCase()}`;
}
/** DEV-000172: Sarvi's Claude time of a job, e.g. `45s`, `3m 20s`, `1h 05m`. */
export function jobTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** Reset time for "Waiting for limit reset · 10:10 pm" (IST, 12-hour; the day is added when it is not today). */
export function limitTime(d: Date | null | undefined): string {
  if (!d) return "";
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true }).format(d).toLowerCase();
  const sameDay = (a: Date, b: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(a) === new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(b);
  return sameDay(d, new Date()) ? time : `${new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short" }).format(d)}, ${time}`;
}
/** Chart axis — "12 Oct" / "12 ऑक्टो". */
export const dayLabel = (d: Date) => dayFmt().format(d);

const rtf = memo((l) => new Intl.RelativeTimeFormat(l, { numeric: "auto" }));

export function ago(d: Date | null | undefined): string {
  if (!d) return "—";
  const sec = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(sec);
  if (abs < 60) return t("time.justNow");
  if (abs < 3600) return rtf().format(Math.round(sec / 60), "minute");
  if (abs < 86400) return rtf().format(Math.round(sec / 3600), "hour");
  if (abs < 86400 * 30) return rtf().format(Math.round(sec / 86400), "day");
  return date(d);
}

/** camelCase status → "In Progress" */
export const humanize = (s: string | null | undefined) =>
  (s ?? "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());

export const initials = (name: string | null | undefined) =>
  (name ?? "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";
