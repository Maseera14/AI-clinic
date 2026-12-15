// A tiny persisted store that stands in for the database. It lives in localStorage,
// so data survives refreshes and is shared between tabs (reception sees patient changes live).
import { useSyncExternalStore } from "react";
import { CLINIC_TODAY, REMINDER_DAYS } from "../config";
import { allUsers, doctorById, registerPatients, seedState, userById, USERS } from "../data/seed";
import type {
  AppNotification,
  Appointment,
  ChangeAction,
  ChatContext,
  ChatMessage,
  ChatState,
  DaySetting,
  DbState,
  NotificationKind,
  Proposal,
  ProposalStatus,
  User,
} from "../types";
import { diffDays, fmtLong, fmtStartLong, splitStart } from "./dates";
import { conflictingAppointments, setSchedule, validateSlot, validateWeek } from "./schedule";

const DB_KEY = "shifacare.db.v1";
const SESSION_KEY = "shifacare.session.v1";

function load(): DbState {
  try {
    const raw = localStorage.getItem(DB_KEY);
    // merge over a fresh seed so data saved by an older version still has every field
    if (raw) return { ...seedState(), ...(JSON.parse(raw) as Partial<DbState>) };
  } catch {
    /* fall through to seed */
  }
  return seedState();
}

/** Pushes data other modules read (availability, extra patients) whenever the saved data changes. */
function publish(s: DbState) {
  setSchedule(s.availability, s.daysOff);
  registerPatients(s.patients);
}

let state: DbState = load();
publish(state);
const listeners = new Set<() => void>();

let lastRaw: string | null = localStorage.getItem(DB_KEY);

function persist() {
  try {
    lastRaw = JSON.stringify(state);
    localStorage.setItem(DB_KEY, lastRaw);
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}

function commit(next: DbState) {
  state = next;
  publish(state);
  persist();
  listeners.forEach((l) => l());
}

window.addEventListener("storage", (e) => {
  if (e.key === DB_KEY) {
    lastRaw = e.newValue;
    state = load();
    publish(state);
    listeners.forEach((l) => l());
  }
  if (e.key === SESSION_KEY) {
    sessionState = readSession();
    listeners.forEach((l) => l());
  }
});

export function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useDb(): DbState {
  return useSyncExternalStore(subscribe, () => state);
}

export function getDb(): DbState {
  return state;
}

// ---------- session ----------

function readSession(): string | null {
  return localStorage.getItem(SESSION_KEY);
}
let sessionState: string | null = readSession();

export function useSessionUserId(): string | null {
  return useSyncExternalStore(subscribe, () => sessionState);
}

export function login(email: string, password: string): { ok: true } | { ok: false; error: string } {
  const e = email.trim().toLowerCase();
  const u = allUsers().find((x) => x.email && x.email === e);
  if (!u || u.password !== password) return { ok: false, error: "Incorrect email or password." };
  localStorage.setItem(SESSION_KEY, u.id);
  sessionState = u.id;
  listeners.forEach((l) => l());
  return { ok: true };
}

export function logout() {
  localStorage.removeItem(SESSION_KEY);
  sessionState = null;
  listeners.forEach((l) => l());
}

// ---------- appointments (the "backend" actions, all validated) ----------

export type ActionResult<T = Appointment> = { ok: true; value: T } | { ok: false; error: string; code?: string };

function actorName(by: string): string {
  if (by === "system") return "system";
  return userById(by)?.role ?? "patient"; // "reception" | "doctor" | "patient"
}

function addLog(
  s: DbState,
  appointmentId: number,
  action: ChangeAction,
  by: string,
  oldStart?: string,
  newStart?: string,
  walkIn?: boolean,
): DbState {
  const u = userById(by);
  return {
    ...s,
    nextLogId: s.nextLogId + 1,
    changelog: [
      ...s.changelog,
      {
        id: s.nextLogId,
        appointmentId,
        action,
        oldStart,
        newStart,
        walkIn: walkIn || undefined,
        by: actorName(by),
        byName: u?.name ?? by,
        time: new Date().toISOString(),
      },
    ],
  };
}

/**
 * Notifications for everyone affected by a change: the patient (confirmation), the doctor and reception.
 */
function addNotifications(
  s: DbState,
  action: ChangeAction,
  appt: Appointment,
  by: string,
  oldStart?: string,
): DbState {
  const patientName = userById(appt.patientId)?.name ?? "A patient";
  const doc = doctorById(appt.doctorId);
  const doctorUser = USERS.find((u) => u.role === "doctor" && u.doctorId === appt.doctorId);
  const actorRole = actorName(by); // "patient" | "reception" | "doctor" | "system"
  const who = actorRole === "patient" ? patientName : actorRole === "doctor" ? doc.name : "Reception";
  const walk = appt.walkIn ? " (walk-in)" : "";
  const byLabel = actorRole === "patient" ? "by patient" : `by ${who.toLowerCase() === "reception" ? "reception" : who}`;
  const newWhen = fmtStartLong(appt.start);
  const oldWhen = oldStart ? fmtStartLong(oldStart) : "";
  // patients are told who changed their booking when it was not themselves
  const patientTail = actorRole === "patient" ? "" : ` (changed ${byLabel})`;

  type Draft = { userId: string; title: string; body: string };
  const drafts: Draft[] = [];

  if (action === "BOOKED") {
    drafts.push({ userId: appt.patientId, title: "Appointment booked", body: `You are booked with ${doc.name} on ${newWhen}.${patientTail}` });
    drafts.push({ userId: doctorUser?.id ?? "", title: `New appointment booked${walk}`, body: `${who} booked ${patientName} for ${newWhen} with you.` });
    drafts.push({ userId: "reception", title: `New appointment booked${walk}`, body: `${patientName} booked ${doc.name} on ${newWhen} (${byLabel}).` });
  } else if (action === "RESCHEDULED") {
    drafts.push({ userId: appt.patientId, title: "Appointment rescheduled", body: `Your appointment with ${doc.name} moved from ${oldWhen} to ${newWhen}.${patientTail}` });
    drafts.push({ userId: doctorUser?.id ?? "", title: "Appointment rescheduled", body: `${patientName}'s appointment moved from ${oldWhen} to ${newWhen} (${byLabel}). The old slot is free again.` });
    drafts.push({ userId: "reception", title: "Appointment rescheduled", body: `${patientName} moved ${doc.short} from ${oldWhen} to ${newWhen} (${byLabel}).` });
  } else {
    drafts.push({ userId: appt.patientId, title: "Appointment cancelled", body: `Your appointment with ${doc.name} on ${oldWhen} was cancelled.${patientTail}` });
    drafts.push({ userId: doctorUser?.id ?? "", title: "Appointment cancelled", body: `${patientName}'s appointment on ${oldWhen} was cancelled (${byLabel}). The slot is free again.` });
    drafts.push({ userId: "reception", title: "Appointment cancelled", body: `${patientName}'s appointment with ${doc.short} on ${oldWhen} was cancelled (${byLabel}).` });
  }
  // never notify the staff member who just did it themselves (patients still get their own confirmation)
  const keep = drafts.filter((d) => d.userId && !(d.userId === by && actorRole !== "patient"));
  drafts.length = 0;
  drafts.push(...keep);

  let nextId = s.nextNotificationId;
  const created: AppNotification[] = drafts.map((d) => ({
    id: nextId++,
    userId: d.userId,
    kind: action,
    title: d.title,
    body: d.body,
    ts: Date.now(),
    read: false,
    appointmentId: appt.id,
  }));
  return { ...s, nextNotificationId: nextId, notifications: [...s.notifications, ...created] };
}

/** Re-read the saved data first, so two tabs acting at the same moment can never both take one slot. */
function syncFromStorage() {
  const raw = localStorage.getItem(DB_KEY);
  if (raw !== null && raw !== lastRaw) {
    lastRaw = raw;
    state = load();
    publish(state);
    listeners.forEach((l) => l());
  }
}

/** Patients may only touch their own bookings, doctors only bookings with them, reception anything. */
function notAllowed(by: string, appt: { patientId: string; doctorId: string }): boolean {
  const role = actorName(by);
  if (role === "reception" || role === "system") return false;
  if (role === "doctor") return userById(by)?.doctorId !== appt.doctorId;
  return by !== appt.patientId;
}

export function bookAppointment(
  patientId: string,
  doctorId: string,
  start: string,
  reason: string,
  by: string,
  opts: { walkIn?: boolean } = {},
): ActionResult {
  syncFromStorage();
  if (userById(patientId)?.role !== "patient") return { ok: false, error: "Unknown patient.", code: "NO_PATIENT" };
  if (actorName(by) === "patient" && by !== patientId) return { ok: false, error: "You can only book for yourself.", code: "FORBIDDEN" };
  const { date, time } = splitStart(start);
  // doctor clash, availability, past dates AND a second appointment for the same patient at that time
  const check = validateSlot(state.appointments, doctorId, date, time, undefined, patientId);
  if (!check.ok) return { ok: false, error: check.message, code: check.code };
  const appt: Appointment = {
    id: state.nextAppointmentId,
    doctorId,
    patientId,
    start,
    status: "BOOKED",
    reason: reason || "Consultation",
    ...(opts.walkIn ? { walkIn: true } : {}),
  };
  let next: DbState = {
    ...state,
    nextAppointmentId: state.nextAppointmentId + 1,
    appointments: [...state.appointments, appt],
  };
  next = addLog(next, appt.id, "BOOKED", by, undefined, start, opts.walkIn);
  next = addNotifications(next, "BOOKED", appt, by);
  commit(next);
  return { ok: true, value: appt };
}

export function rescheduleAppointment(appointmentId: number, newStart: string, by: string): ActionResult {
  syncFromStorage();
  const appt = state.appointments.find((a) => a.id === appointmentId);
  if (!appt || appt.status !== "BOOKED") return { ok: false, error: "That appointment is no longer active.", code: "GONE" };
  if (notAllowed(by, appt)) return { ok: false, error: "You can only change your own appointments.", code: "FORBIDDEN" };
  const { date, time } = splitStart(newStart);
  const check = validateSlot(state.appointments, appt.doctorId, date, time, appt.id, appt.patientId);
  if (!check.ok) return { ok: false, error: check.message, code: check.code };
  const updated = { ...appt, start: newStart };
  let next: DbState = {
    ...state,
    appointments: state.appointments.map((a) => (a.id === appt.id ? updated : a)),
  };
  next = addLog(next, appt.id, "RESCHEDULED", by, appt.start, newStart, appt.walkIn);
  next = addNotifications(next, "RESCHEDULED", updated, by, appt.start);
  commit(next);
  return { ok: true, value: updated };
}

export function cancelAppointment(appointmentId: number, by: string): ActionResult {
  syncFromStorage();
  const appt = state.appointments.find((a) => a.id === appointmentId);
  if (!appt || appt.status !== "BOOKED") return { ok: false, error: "That appointment is no longer active.", code: "GONE" };
  if (notAllowed(by, appt)) return { ok: false, error: "You can only change your own appointments.", code: "FORBIDDEN" };
  const updated: Appointment = { ...appt, status: "CANCELLED" };
  let next: DbState = {
    ...state,
    appointments: state.appointments.map((a) => (a.id === appt.id ? updated : a)),
  };
  next = addLog(next, appt.id, "CANCELLED", by, appt.start, undefined, appt.walkIn);
  next = addNotifications(next, "CANCELLED", updated, by, appt.start);
  commit(next);
  return { ok: true, value: updated };
}

// ---------- patients (added by reception) ----------

export function addPatient(
  input: { name: string; phone?: string; email?: string },
  _by = "reception",
): ActionResult<User> {
  syncFromStorage();
  const name = input.name.trim().replace(/\s+/g, " ");
  const phone = (input.phone ?? "").trim();
  const email = (input.email ?? "").trim().toLowerCase();
  if (name.length < 2) return { ok: false, error: "Please enter the patient's full name." };
  if (phone && !/^[+()\-\s\d]{7,20}$/.test(phone)) return { ok: false, error: "That phone number doesn't look right." };
  if (email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "That email address doesn't look right." };
    if (allUsers().some((u) => u.email === email)) return { ok: false, error: "A user with this email already exists." };
  }
  if (allUsers().some((u) => u.role === "patient" && u.name.toLowerCase() === name.toLowerCase() && (u.phone ?? "") === phone)) {
    return { ok: false, error: "This patient is already registered (same name and phone)." };
  }
  const patient: User = {
    id: `p${state.nextPatientId}`,
    name,
    email,
    password: "Demo123!",
    role: "patient",
    phone: phone || undefined,
    createdByReception: true,
  };
  commit({ ...state, patients: [...state.patients, patient], nextPatientId: state.nextPatientId + 1 });
  return { ok: true, value: patient };
}

// ---------- doctor availability ----------

function notifyReception(s: DbState, title: string, body: string, kind: NotificationKind = "AVAILABILITY"): DbState {
  const n: AppNotification = { id: s.nextNotificationId, userId: "reception", kind, title, body, ts: Date.now(), read: false };
  return { ...s, nextNotificationId: s.nextNotificationId + 1, notifications: [...s.notifications, n] };
}

export type AvailabilityResult =
  | { ok: true }
  | { ok: false; error: string; conflicts?: Appointment[] };

/** Saves a doctor's weekly schedule. Refused if it would strand patients who already have bookings. */
export function saveAvailability(doctorId: string, week: DaySetting[]): AvailabilityResult {
  syncFromStorage();
  const bad = validateWeek(week);
  if (bad) return { ok: false, error: bad };
  if (!week.some((d) => d.enabled)) return { ok: false, error: "Turn on at least one working day." };
  const conflicts = conflictingAppointments(state.appointments, doctorId, week, state.daysOff);
  if (conflicts.length) {
    return {
      ok: false,
      error: `${conflicts.length} existing booking${conflicts.length > 1 ? "s" : ""} would no longer fit. Move or cancel ${conflicts.length > 1 ? "them" : "it"} first (reception can help), then save again.`,
      conflicts,
    };
  }
  let next: DbState = { ...state, availability: { ...state.availability, [doctorId]: week } };
  next = notifyReception(next, "Doctor availability updated", `${doctorById(doctorId).name} changed their weekly schedule.`);
  commit(next);
  return { ok: true };
}

export function addDayOff(doctorId: string, date: string, reason: string): AvailabilityResult {
  syncFromStorage();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Pick a date." };
  if (date < CLINIC_TODAY) return { ok: false, error: "That date has already passed." };
  if (state.daysOff.some((d) => d.doctorId === doctorId && d.date === date)) return { ok: false, error: "That day is already marked as off." };
  const off = [...state.daysOff, { id: state.nextDayOffId, doctorId, date, reason: reason.trim() }];
  const conflicts = conflictingAppointments(state.appointments, doctorId, state.availability[doctorId], off);
  if (conflicts.length) {
    return {
      ok: false,
      error: `${conflicts.length} patient${conflicts.length > 1 ? "s are" : " is"} booked that day. Move or cancel ${conflicts.length > 1 ? "those bookings" : "that booking"} first, then mark the day off.`,
      conflicts,
    };
  }
  let next: DbState = { ...state, daysOff: off, nextDayOffId: state.nextDayOffId + 1 };
  next = notifyReception(next, "Doctor day off added", `${doctorById(doctorId).name} will be unavailable on ${fmtLong(date)}${reason.trim() ? ` (${reason.trim()})` : ""}.`);
  commit(next);
  return { ok: true };
}

export function removeDayOff(id: number) {
  syncFromStorage();
  const d = state.daysOff.find((x) => x.id === id);
  if (!d) return;
  let next: DbState = { ...state, daysOff: state.daysOff.filter((x) => x.id !== id) };
  next = notifyReception(next, "Doctor day off removed", `${doctorById(d.doctorId).name} is available again on ${fmtLong(d.date)}.`);
  commit(next);
}

// ---------- notifications ----------

export function markNotificationRead(id: number) {
  if (!state.notifications.some((n) => n.id === id && !n.read)) return;
  commit({ ...state, notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) });
}

export function markAllNotificationsRead(userId: string) {
  if (!state.notifications.some((n) => n.userId === userId && !n.read)) return;
  commit({ ...state, notifications: state.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)) });
}

export function clearNotifications(userId: string) {
  commit({ ...state, notifications: state.notifications.filter((n) => n.userId !== userId) });
}

/**
 * Keeps a patient's appointment reminders up to date: one reminder per booked appointment that is
 * today or within REMINDER_DAYS, and stale ones (moved / cancelled / passed) are removed.
 */
export function syncReminders(patientId: string) {
  const wanted = state.appointments.filter((a) => {
    if (a.patientId !== patientId || a.status !== "BOOKED") return false;
    const d = diffDays(CLINIC_TODAY, splitStart(a.start).date);
    return d >= 0 && d <= REMINDER_DAYS;
  });
  const keyOf = (a: Appointment) => `rem:${a.id}:${a.start}`;
  const wantedKeys = new Set(wanted.map(keyOf));
  const existing = state.notifications.filter((n) => n.userId === patientId && n.kind === "REMINDER");
  const stale = existing.filter((n) => !n.key || !wantedKeys.has(n.key));
  const missing = wanted.filter((a) => !existing.some((n) => n.key === keyOf(a)));
  if (!stale.length && !missing.length) return;

  let nextId = state.nextNotificationId;
  const created: AppNotification[] = missing.map((a) => {
    const { date, time } = splitStart(a.start);
    const days = diffDays(CLINIC_TODAY, date);
    const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
    return {
      id: nextId++,
      userId: patientId,
      kind: "REMINDER" as const,
      title: `Reminder: appointment ${when}`,
      body: `${doctorById(a.doctorId).name}, ${fmtLong(date)} at ${time}.`,
      ts: Date.now(),
      read: false,
      appointmentId: a.id,
      key: keyOf(a),
    };
  });
  const staleIds = new Set(stale.map((n) => n.id));
  commit({
    ...state,
    nextNotificationId: nextId,
    notifications: [...state.notifications.filter((n) => !staleIds.has(n.id)), ...created],
  });
}

// ---------- chat persistence ----------

const emptyChat: ChatState = { messages: [], context: {} };

export function getChat(patientId: string): ChatState {
  return state.chats[patientId] ?? emptyChat;
}

export function appendMessages(patientId: string, msgs: ChatMessage[], context?: ChatContext) {
  const chat = getChat(patientId);
  commit({
    ...state,
    chats: {
      ...state.chats,
      [patientId]: {
        messages: [...chat.messages, ...msgs],
        context: context ?? chat.context,
      },
    },
  });
}

export function setChatContext(patientId: string, context: ChatContext) {
  const chat = getChat(patientId);
  commit({ ...state, chats: { ...state.chats, [patientId]: { ...chat, context } } });
}

export function setProposalStatus(patientId: string, proposalId: string, status: ProposalStatus) {
  const chat = getChat(patientId);
  const messages = chat.messages.map((m) =>
    m.proposal && m.proposal.id === proposalId ? { ...m, proposal: { ...m.proposal, status } as Proposal } : m,
  );
  commit({ ...state, chats: { ...state.chats, [patientId]: { ...chat, messages } } });
}

export function clearChat(patientId: string) {
  const chats = { ...state.chats };
  delete chats[patientId];
  commit({ ...state, chats });
}

// ---------- admin ----------

export function resetDemoData() {
  commit(seedState({ simulateAiFailure: state.simulateAiFailure }));
}

export function setSimulateAiFailure(v: boolean) {
  commit({ ...state, simulateAiFailure: v });
}

export { CLINIC_TODAY };
