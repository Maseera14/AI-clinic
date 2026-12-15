// The "rules engine". The assistant, the booking forms and reception all go through here, so
// there is exactly one definition of "is this slot bookable?".
import { CLINIC_NOW_TIME, CLINIC_TODAY, SLOT_MINUTES } from "../config";
import { DOCTORS, defaultAvailability, doctorById, userById } from "../data/seed";
import type { Appointment, DayOff, DaySetting, SlotOption } from "../types";
import { addDays, dayLong, dow, fmtLong, joinStart, minutesToTime, splitStart, timeToMinutes } from "./dates";

// Current availability. The store pushes new values in here whenever the saved data changes.
let availability: Record<string, DaySetting[]> = defaultAvailability();
let daysOff: DayOff[] = [];

export function setSchedule(a: Record<string, DaySetting[]>, off: DayOff[]) {
  availability = a;
  daysOff = off;
}

export type SlotErrorCode =
  | "PAST"
  | "CLOSED_DAY"
  | "DOCTOR_OFF"
  | "OUTSIDE_HOURS"
  | "NOT_SLOT"
  | "TAKEN"
  | "PATIENT_CLASH";

export type SlotCheck = { ok: true } | { ok: false; code: SlotErrorCode; message: string };

const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function getWeek(doctorId: string): DaySetting[] {
  return availability[doctorId] ?? defaultAvailability()[doctorId];
}

/** The enabled setting for that doctor on that weekday, if any (ignores one-off days off). */
export function weekdaySetting(doctorId: string, date: string): DaySetting | undefined {
  const s = getWeek(doctorId)[dow(date)];
  return s?.enabled ? s : undefined;
}

export function dayOffOn(doctorId: string, date: string): DayOff | undefined {
  return daysOff.find((d) => d.doctorId === doctorId && d.date === date);
}

export function doctorWorksOn(doctorId: string, date: string): boolean {
  return !!weekdaySetting(doctorId, date) && !dayOffOn(doctorId, date);
}

/** Nobody sees patients that weekday (e.g. Saturday / Sunday by default). */
export function clinicClosedOn(date: string): boolean {
  return !DOCTORS.some((d) => !!weekdaySetting(d.id, date));
}

export function slotTimes(doctorId: string, date: string): string[] {
  const s = weekdaySetting(doctorId, date);
  if (!s) return [];
  const out: string[] = [];
  for (let m = timeToMinutes(s.start); m + SLOT_MINUTES <= timeToMinutes(s.end); m += SLOT_MINUTES) {
    out.push(minutesToTime(m));
  }
  return out;
}

/** Earliest start / latest end over all enabled days (used to read "at 4" as 16:00). */
export function doctorWindow(doctorId: string): { start: number; end: number } | undefined {
  const days = getWeek(doctorId).filter((d) => d.enabled);
  if (!days.length) return undefined;
  return {
    start: Math.min(...days.map((d) => timeToMinutes(d.start))),
    end: Math.max(...days.map((d) => timeToMinutes(d.end))),
  };
}

/** "Mon, Wed, Fri · 15:00–18:00"; different hours on different days become separate groups. */
export function availabilitySummary(doctorId: string): string {
  const week = getWeek(doctorId);
  const groups: { hours: string; days: string[] }[] = [];
  for (const wd of WEEK_ORDER) {
    const s = week[wd];
    if (!s?.enabled) continue;
    const hours = `${s.start}–${s.end}`;
    const g = groups.find((x) => x.hours === hours);
    if (g) g.days.push(SHORT[wd]);
    else groups.push({ hours, days: [SHORT[wd]] });
  }
  if (!groups.length) return "No availability set";
  return groups.map((g) => `${g.days.join(", ")} · ${g.hours}`).join("; ");
}

export function workingDaysLabel(doctorId: string): string {
  return availabilitySummary(doctorId);
}

function isPast(date: string, time: string): boolean {
  if (date < CLINIC_TODAY) return true;
  if (date === CLINIC_TODAY && timeToMinutes(time) <= timeToMinutes(CLINIC_NOW_TIME)) return true;
  return false;
}

export function isSlotTaken(appointments: Appointment[], doctorId: string, start: string, ignoreId?: number): boolean {
  return appointments.some(
    (a) => a.status === "BOOKED" && a.doctorId === doctorId && a.start === start && a.id !== ignoreId,
  );
}

/** The patient already holds a (different) booked appointment that starts at the same time. */
export function patientClash(
  appointments: Appointment[],
  patientId: string,
  start: string,
  ignoreId?: number,
): Appointment | undefined {
  return appointments.find((a) => a.status === "BOOKED" && a.patientId === patientId && a.start === start && a.id !== ignoreId);
}

export function validateSlot(
  appointments: Appointment[],
  doctorId: string,
  date: string,
  time: string,
  ignoreId?: number,
  patientId?: string,
): SlotCheck {
  const doc = doctorById(doctorId);
  if (clinicClosedOn(date)) {
    return { ok: false, code: "CLOSED_DAY", message: `The clinic is closed on ${dayLong(date)}s.` };
  }
  const off = dayOffOn(doctorId, date);
  if (off) {
    return {
      ok: false,
      code: "DOCTOR_OFF",
      message: `${doc.name} is not available on ${fmtLong(date)}${off.reason ? ` (${off.reason})` : ""}.`,
    };
  }
  const setting = weekdaySetting(doctorId, date);
  if (!setting) {
    return {
      ok: false,
      code: "DOCTOR_OFF",
      message: `${doc.name} does not work on ${dayLong(date)}s (${availabilitySummary(doctorId)}).`,
    };
  }
  const mins = timeToMinutes(time);
  const start = timeToMinutes(setting.start);
  const end = timeToMinutes(setting.end);
  if (mins < start || mins + SLOT_MINUTES > end) {
    return {
      ok: false,
      code: "OUTSIDE_HOURS",
      message: `${doc.name} sees patients ${setting.start}–${setting.end} on ${dayLong(date)}s; the last slot starts at ${minutesToTime(end - SLOT_MINUTES)}.`,
    };
  }
  if ((mins - start) % SLOT_MINUTES !== 0) {
    return { ok: false, code: "NOT_SLOT", message: "Appointments are in 30-minute slots (for example 10:00, 10:30, 11:00)." };
  }
  if (isPast(date, time)) {
    return { ok: false, code: "PAST", message: `${fmtLong(date)} at ${time} has already passed (today is ${fmtLong(CLINIC_TODAY)}).` };
  }
  const startStr = joinStart(date, time);
  if (isSlotTaken(appointments, doctorId, startStr, ignoreId)) {
    return { ok: false, code: "TAKEN", message: `${doc.name} is already booked on ${fmtLong(date)} at ${time}.` };
  }
  if (patientId) {
    const clash = patientClash(appointments, patientId, startStr, ignoreId);
    if (clash) {
      const who = userById(patientId)?.name ?? "This patient";
      return {
        ok: false,
        code: "PATIENT_CLASH",
        message: `${who} already has an appointment with ${doctorById(clash.doctorId).name} on ${fmtLong(date)} at ${time}. One person cannot hold two appointments at the same time.`,
      };
    }
  }
  return { ok: true };
}

export function freeSlots(
  appointments: Appointment[],
  doctorId: string,
  date: string,
  ignoreId?: number,
  patientId?: string,
): string[] {
  return slotTimes(doctorId, date).filter((t) => validateSlot(appointments, doctorId, date, t, ignoreId, patientId).ok);
}

/** Next working dates for a doctor (excluding the past, weekly off-days and one-off days off). */
export function nextWorkingDates(doctorId: string, from: string, count: number, includeFrom = true): string[] {
  const out: string[] = [];
  let d = includeFrom ? from : addDays(from, 1);
  for (let i = 0; i < 90 && out.length < count; i++, d = addDays(d, 1)) {
    if (d < CLINIC_TODAY) continue;
    if (doctorWorksOn(doctorId, d)) out.push(d);
  }
  return out;
}

interface NearestOpts {
  count?: number;
  perDate?: number;
  horizonDays?: number;
  ignoreId?: number;
  patientId?: string;
  /** only look at dates after the requested date (used when the requested day is closed) */
  afterOnly?: boolean;
}

/** Free slots closest in time to the requested date/time. */
export function nearestSlots(
  appointments: Appointment[],
  doctorId: string,
  date: string,
  time: string,
  opts: NearestOpts = {},
): SlotOption[] {
  const { count = 4, perDate = 2, horizonDays = 21, ignoreId, patientId, afterOnly = false } = opts;
  const target = timeToMinutes(time);
  const candidates: { start: string; dist: number; date: string }[] = [];
  for (let i = -horizonDays; i <= horizonDays; i++) {
    const d = addDays(date, i);
    if (afterOnly && d <= date) continue;
    for (const t of freeSlots(appointments, doctorId, d, ignoreId, patientId)) {
      const start = joinStart(d, t);
      // same day first, then neighbouring days; within a day, closest to the requested time
      candidates.push({ start, date: d, dist: Math.abs(i) * 10000 + Math.abs(timeToMinutes(t) - target) });
    }
  }
  candidates.sort((a, b) => a.dist - b.dist || (a.start < b.start ? -1 : 1));
  const perDateCount: Record<string, number> = {};
  const picked: { start: string; date: string }[] = [];
  for (const c of candidates) {
    perDateCount[c.date] = (perDateCount[c.date] ?? 0) + 1;
    if (perDateCount[c.date] > perDate) continue;
    picked.push(c);
    if (picked.length >= count) break;
  }
  picked.sort((a, b) => (a.start < b.start ? -1 : 1));
  return picked.map((p) => ({ doctorId, start: p.start }));
}

/** Validates a proposed weekly schedule (30-minute grid, end after start). Returns an error text or null. */
export function validateWeek(week: DaySetting[]): string | null {
  for (let wd = 0; wd < 7; wd++) {
    const s = week[wd];
    if (!s.enabled) continue;
    const name = dayLong(addDays("2026-12-13", wd)); // 13 Dec 2026 is a Sunday
    const a = timeToMinutes(s.start);
    const b = timeToMinutes(s.end);
    if (a % SLOT_MINUTES !== 0 || b % SLOT_MINUTES !== 0) return `${name}: times must be on the half hour (for example 10:00 or 10:30).`;
    if (b - a < SLOT_MINUTES) return `${name}: the end time must be at least ${SLOT_MINUTES} minutes after the start time.`;
  }
  return null;
}

/**
 * Booked, upcoming appointments of a doctor that would no longer fit a proposed weekly schedule / days off.
 * Used to stop a doctor from changing availability underneath patients who already have bookings.
 */
export function conflictingAppointments(
  appointments: Appointment[],
  doctorId: string,
  week: DaySetting[],
  off: DayOff[],
): Appointment[] {
  return appointments.filter((a) => {
    if (a.status !== "BOOKED" || a.doctorId !== doctorId) return false;
    const { date, time } = splitStart(a.start);
    if (date < CLINIC_TODAY) return false;
    if (off.some((d) => d.doctorId === doctorId && d.date === date)) return true;
    const s = week[dow(date)];
    if (!s?.enabled) return true;
    const m = timeToMinutes(time);
    return m < timeToMinutes(s.start) || m + SLOT_MINUTES > timeToMinutes(s.end);
  });
}
