// Notifications are derived from the appointment data the API already returns:
//  - every history entry (booked / rescheduled / cancelled) becomes a notice for whoever can see that appointment
//  - patients also get reminders for upcoming appointments close to the clinic date
import { REMINDER_DAYS } from "../config";
import type { Appointment, ChangeAction, Clinic, User } from "../types";
import { diffDays, fmtIsoLong, isoDate } from "./dates";

export type NoticeKind = ChangeAction | "REMINDER";

export interface Notice {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  ts: number;
  /** clinic-local "when" label */
  when: string;
}

export function buildNotices(user: User, appointments: Appointment[], clinic: Clinic): Notice[] {
  const out: Notice[] = [];
  const patient = user.role === "PATIENT";

  for (const a of appointments) {
    const who = patient ? "Your appointment" : `${a.patientName}'s appointment`;
    for (const h of a.history) {
      const oldWhen = h.oldStart ? fmtIsoLong(h.oldStart) : "";
      const newWhen = h.newStart ? fmtIsoLong(h.newStart) : a.fullLabel;
      let title: string;
      let body: string;
      if (h.action === "BOOKED") {
        title = patient ? "Appointment booked" : "New appointment booked";
        body = patient ? `You are booked with ${a.doctorName} on ${newWhen}.` : `${a.patientName} booked ${a.doctorName} on ${newWhen}.`;
      } else if (h.action === "RESCHEDULED") {
        title = "Appointment rescheduled";
        body = `${who} with ${a.doctorName} moved from ${oldWhen} to ${newWhen}.`;
      } else {
        title = "Appointment cancelled";
        body = `${who} with ${a.doctorName} on ${oldWhen || a.fullLabel} was cancelled.`;
      }
      out.push({
        id: `h:${h.id}`,
        kind: h.action,
        title,
        body: h.summary ? `${body} (${h.summary})` : body,
        ts: Date.parse(h.createdAt) || 0,
        when: h.createdAt,
      });
    }

    if (patient && a.status === "BOOKED") {
      const days = diffDays(clinic.clinicDate, isoDate(a.startAt));
      if (days >= 0 && days <= REMINDER_DAYS) {
        out.push({
          id: `r:${a.id}:${a.startAt}`,
          kind: "REMINDER",
          title: days === 0 ? "Reminder: appointment today" : days === 1 ? "Reminder: appointment tomorrow" : `Reminder: appointment in ${days} days`,
          body: `${a.doctorName}, ${a.fullLabel}.`,
          ts: Date.parse(clinic.clinicNow) || 0,
          when: clinic.clinicNow,
        });
      }
    }
  }
  return out.sort((x, y) => y.ts - x.ts || (x.id < y.id ? 1 : -1));
}

// ---- read / cleared state (a per-browser UI preference, not clinic data) ----

interface Marks {
  read: string[];
  cleared: string[];
}
const key = (userId: string) => `shifacare.notices.${userId}`;

export function loadMarks(userId: string): Marks {
  try {
    const raw = JSON.parse(localStorage.getItem(key(userId)) ?? "null") as Marks | null;
    if (raw && Array.isArray(raw.read) && Array.isArray(raw.cleared)) return raw;
  } catch {
    /* ignore */
  }
  return { read: [], cleared: [] };
}

export function saveMarks(userId: string, m: Marks) {
  localStorage.setItem(key(userId), JSON.stringify(m));
}
