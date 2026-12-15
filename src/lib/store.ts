// A tiny persisted store that stands in for the database. It lives in localStorage,
// so data survives refreshes and is shared between tabs (reception sees patient changes live).
import { useSyncExternalStore } from "react";
import { CLINIC_TODAY, REMINDER_DAYS } from "../config";
import { doctorById, seedState, userById, USERS } from "../data/seed";
import type {
  AppNotification,
  Appointment,
  ChangeAction,
  ChatContext,
  ChatMessage,
  ChatState,
  DbState,
  Proposal,
  ProposalStatus,
} from "../types";
import { diffDays, fmtLong, fmtStartLong, splitStart } from "./dates";
import { validateSlot } from "./schedule";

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

let state: DbState = load();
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
  persist();
  listeners.forEach((l) => l());
}

window.addEventListener("storage", (e) => {
  if (e.key === DB_KEY) {
    lastRaw = e.newValue;
    state = load();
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
  const u = USERS.find((x) => x.email === e);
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
  if (by === "reception") return "reception";
  if (by === "system") return "system";
  return "patient";
}

function addLog(
  s: DbState,
  appointmentId: number,
  action: ChangeAction,
  by: string,
  oldStart?: string,
  newStart?: string,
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
  const byPatient = by === appt.patientId;
  const who = byPatient ? patientName : "Reception";
  const newWhen = fmtStartLong(appt.start);
  const oldWhen = oldStart ? fmtStartLong(oldStart) : "";

  type Draft = { userId: string; title: string; body: string };
  const drafts: Draft[] = [];

  if (action === "BOOKED") {
    drafts.push({ userId: appt.patientId, title: "Appointment booked", body: `You are booked with ${doc.name} on ${newWhen}.` });
    if (doctorUser) drafts.push({ userId: doctorUser.id, title: "New appointment booked", body: `${who} booked ${newWhen} with you.` });
    if (by !== "reception") drafts.push({ userId: "reception", title: "New appointment booked", body: `${patientName} booked ${doc.name} on ${newWhen}.` });
  } else if (action === "RESCHEDULED") {
    drafts.push({ userId: appt.patientId, title: "Appointment rescheduled", body: `Your appointment with ${doc.name} moved from ${oldWhen} to ${newWhen}.` });
    if (doctorUser) drafts.push({ userId: doctorUser.id, title: "Appointment rescheduled", body: `${patientName}'s appointment moved from ${oldWhen} to ${newWhen}. The old slot is free again.` });
    if (by !== "reception") drafts.push({ userId: "reception", title: "Appointment rescheduled", body: `${patientName} moved ${doc.short} from ${oldWhen} to ${newWhen} (by patient).` });
  } else {
    drafts.push({ userId: appt.patientId, title: "Appointment cancelled", body: `Your appointment with ${doc.name} on ${oldWhen} was cancelled.` });
    if (doctorUser) drafts.push({ userId: doctorUser.id, title: "Appointment cancelled", body: `${patientName} cancelled the appointment on ${oldWhen}. The slot is free again.` });
    if (by !== "reception") drafts.push({ userId: "reception", title: "Appointment cancelled", body: `${patientName} cancelled ${doc.short} on ${oldWhen} (by patient).` });
  }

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
    listeners.forEach((l) => l());
  }
}

export function bookAppointment(
  patientId: string,
  doctorId: string,
  start: string,
  reason: string,
  by: string,
): ActionResult {
  syncFromStorage();
  const { date, time } = splitStart(start);
  const check = validateSlot(state.appointments, doctorId, date, time);
  if (!check.ok) return { ok: false, error: check.message, code: check.code };
  const appt: Appointment = {
    id: state.nextAppointmentId,
    doctorId,
    patientId,
    start,
    status: "BOOKED",
    reason: reason || "Consultation",
  };
  let next: DbState = {
    ...state,
    nextAppointmentId: state.nextAppointmentId + 1,
    appointments: [...state.appointments, appt],
  };
  next = addLog(next, appt.id, "BOOKED", by, undefined, start);
  next = addNotifications(next, "BOOKED", appt, by);
  commit(next);
  return { ok: true, value: appt };
}

export function rescheduleAppointment(appointmentId: number, newStart: string, by: string): ActionResult {
  syncFromStorage();
  const appt = state.appointments.find((a) => a.id === appointmentId);
  if (!appt || appt.status !== "BOOKED") return { ok: false, error: "That appointment is no longer active.", code: "GONE" };
  const { date, time } = splitStart(newStart);
  const check = validateSlot(state.appointments, appt.doctorId, date, time, appt.id);
  if (!check.ok) return { ok: false, error: check.message, code: check.code };
  const updated = { ...appt, start: newStart };
  let next: DbState = {
    ...state,
    appointments: state.appointments.map((a) => (a.id === appt.id ? updated : a)),
  };
  next = addLog(next, appt.id, "RESCHEDULED", by, appt.start, newStart);
  next = addNotifications(next, "RESCHEDULED", updated, by, appt.start);
  commit(next);
  return { ok: true, value: updated };
}

export function cancelAppointment(appointmentId: number, by: string): ActionResult {
  syncFromStorage();
  const appt = state.appointments.find((a) => a.id === appointmentId);
  if (!appt || appt.status !== "BOOKED") return { ok: false, error: "That appointment is no longer active.", code: "GONE" };
  const updated: Appointment = { ...appt, status: "CANCELLED" };
  let next: DbState = {
    ...state,
    appointments: state.appointments.map((a) => (a.id === appt.id ? updated : a)),
  };
  next = addLog(next, appt.id, "CANCELLED", by, appt.start, undefined);
  next = addNotifications(next, "CANCELLED", updated, by, appt.start);
  commit(next);
  return { ok: true, value: updated };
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
