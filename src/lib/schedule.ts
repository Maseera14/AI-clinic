// The "rules engine". The assistant never decides availability itself: every check goes through here.
import { CLINIC_NOW_TIME, CLINIC_TODAY, SLOT_MINUTES } from "../config";
import { doctorById } from "../data/seed";
import type { Appointment, SlotOption } from "../types";
import {
  addDays,
  dayLong,
  dow,
  fmtLong,
  isWeekend,
  joinStart,
  minutesToTime,
  timeToMinutes,
} from "./dates";

export type SlotErrorCode = "PAST" | "CLOSED_DAY" | "DOCTOR_OFF" | "OUTSIDE_HOURS" | "NOT_SLOT" | "TAKEN";

export type SlotCheck = { ok: true } | { ok: false; code: SlotErrorCode; message: string };

export function slotTimes(doctorId: string): string[] {
  const d = doctorById(doctorId);
  const out: string[] = [];
  for (let m = timeToMinutes(d.startTime); m + SLOT_MINUTES <= timeToMinutes(d.endTime); m += SLOT_MINUTES) {
    out.push(minutesToTime(m));
  }
  return out;
}

export function doctorWorksOn(doctorId: string, date: string): boolean {
  return doctorById(doctorId).days.includes(dow(date));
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

export function workingDaysLabel(doctorId: string): string {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return doctorById(doctorId)
    .days.map((d) => names[d])
    .join(", ");
}

export function validateSlot(
  appointments: Appointment[],
  doctorId: string,
  date: string,
  time: string,
  ignoreId?: number,
): SlotCheck {
  const doc = doctorById(doctorId);
  if (isWeekend(date)) {
    return { ok: false, code: "CLOSED_DAY", message: `The clinic is closed on ${dayLong(date)}s (open Monday to Friday).` };
  }
  if (!doctorWorksOn(doctorId, date)) {
    return {
      ok: false,
      code: "DOCTOR_OFF",
      message: `${doc.name} does not work on ${dayLong(date)}s (${workingDaysLabel(doctorId)}, ${doc.startTime}–${doc.endTime}).`,
    };
  }
  const mins = timeToMinutes(time);
  const start = timeToMinutes(doc.startTime);
  const end = timeToMinutes(doc.endTime);
  if (mins < start || mins + SLOT_MINUTES > end) {
    return {
      ok: false,
      code: "OUTSIDE_HOURS",
      message: `${doc.name} sees patients ${doc.startTime}–${doc.endTime}; the last slot starts at ${minutesToTime(end - SLOT_MINUTES)}.`,
    };
  }
  if ((mins - start) % SLOT_MINUTES !== 0) {
    return { ok: false, code: "NOT_SLOT", message: "Appointments are in 30-minute slots (for example 10:00, 10:30, 11:00)." };
  }
  if (isPast(date, time)) {
    return { ok: false, code: "PAST", message: `${fmtLong(date)} at ${time} has already passed (today is ${fmtLong(CLINIC_TODAY)}).` };
  }
  if (isSlotTaken(appointments, doctorId, joinStart(date, time), ignoreId)) {
    return { ok: false, code: "TAKEN", message: `${doc.name} is already booked on ${fmtLong(date)} at ${time}.` };
  }
  return { ok: true };
}

export function freeSlots(appointments: Appointment[], doctorId: string, date: string, ignoreId?: number): string[] {
  if (!doctorWorksOn(doctorId, date) || isWeekend(date)) return [];
  return slotTimes(doctorId).filter((t) => validateSlot(appointments, doctorId, date, t, ignoreId).ok);
}

/** Next working dates for a doctor (excluding the past). */
export function nextWorkingDates(doctorId: string, from: string, count: number, includeFrom = true): string[] {
  const out: string[] = [];
  let d = includeFrom ? from : addDays(from, 1);
  for (let i = 0; i < 60 && out.length < count; i++, d = addDays(d, 1)) {
    if (d < CLINIC_TODAY) continue;
    if (doctorWorksOn(doctorId, d) && !isWeekend(d)) out.push(d);
  }
  return out;
}

interface NearestOpts {
  count?: number;
  perDate?: number;
  horizonDays?: number;
  ignoreId?: number;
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
  const { count = 4, perDate = 2, horizonDays = 21, ignoreId, afterOnly = false } = opts;
  const target = timeToMinutes(time);
  const candidates: { start: string; dist: number; date: string }[] = [];
  for (let i = -horizonDays; i <= horizonDays; i++) {
    const d = addDays(date, i);
    if (afterOnly && d <= date) continue;
    for (const t of freeSlots(appointments, doctorId, d, ignoreId)) {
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
