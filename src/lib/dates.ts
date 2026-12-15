// Date helpers. Dates are plain "YYYY-MM-DD" strings, times "HH:mm", datetimes "YYYY-MM-DDTHH:mm".
// Everything is computed in UTC on purpose so the browser time zone can never shift a day.

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const DAY_NAMES_LONG = DAY_LONG;
export const MONTH_NAMES_LONG = MONTH_LONG;
export const MONTH_NAMES_SHORT = MONTH_SHORT;

function toUTC(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function makeDate(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return fromUTC(dt);
}

export function addDays(date: string, n: number): string {
  const d = toUTC(date);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

export function diffDays(a: string, b: string): number {
  return Math.round((toUTC(b).getTime() - toUTC(a).getTime()) / 86400000);
}

export function dow(date: string): number {
  return toUTC(date).getUTCDay();
}

export function isWeekend(date: string): boolean {
  const d = dow(date);
  return d === 0 || d === 6;
}

export function dayShort(date: string): string {
  return DAY_SHORT[dow(date)];
}

export function dayLong(date: string): string {
  return DAY_LONG[dow(date)];
}

/** "Thu 17 Dec" */
export function fmtShort(date: string): string {
  const d = toUTC(date);
  return `${DAY_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

/** "Thu 17 Dec 2026" */
export function fmtMedium(date: string): string {
  return `${fmtShort(date)} ${toUTC(date).getUTCFullYear()}`;
}

/** "Thursday 17 December 2026" */
export function fmtLong(date: string): string {
  const d = toUTC(date);
  return `${DAY_LONG[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function splitStart(start: string): { date: string; time: string } {
  const [date, time] = start.split("T");
  return { date, time };
}

export function joinStart(date: string, time: string): string {
  return `${date}T${time}`;
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "Thu 17 Dec, 11:00" */
export function fmtStartShort(start: string): string {
  const { date, time } = splitStart(start);
  return `${fmtShort(date)}, ${time}`;
}

/** "Thursday 17 December 2026 at 11:00" */
export function fmtStartLong(start: string): string {
  const { date, time } = splitStart(start);
  return `${fmtLong(date)} at ${time}`;
}

/** Minutes since an arbitrary epoch, for distance scoring. */
export function absMinutes(start: string): number {
  const { date, time } = splitStart(start);
  return diffDays("2000-01-01", date) * 1440 + timeToMinutes(time);
}

export function fmtTimeStamp(iso: string): string {
  // iso is a real ISO timestamp from Date.now(); shown in local format
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// ---- helpers for API timestamps such as "2026-12-17T11:00:00+05:00" (already in clinic local time) ----

/** "2026-12-17T11:00:00+05:00" -> "2026-12-17T11:00" */
export function localStart(iso: string): string {
  return iso.slice(0, 16);
}

export function isoDate(iso: string): string {
  return iso.slice(0, 10);
}

export function isoTime(iso: string): string {
  return iso.slice(11, 16);
}

/** "Thursday 17 December 2026 at 11:00" */
export function fmtIsoLong(iso: string): string {
  return fmtStartLong(localStart(iso));
}

/** "Thu 17 Dec, 11:00" */
export function fmtIsoShort(iso: string): string {
  return fmtStartShort(localStart(iso));
}

/** "Tue 15 Dec, 11:42" for a created-at style timestamp */
export function fmtWhen(iso: string): string {
  return `${fmtShort(isoDate(iso))}, ${isoTime(iso)}`;
}
