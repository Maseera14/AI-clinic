// A tiny persisted store that stands in for the database. It lives in localStorage,
// so data survives refreshes and is shared between tabs (reception sees patient changes live).
import { useSyncExternalStore } from "react";
import { CLINIC_TODAY } from "../config";
import { seedState, userById, USERS } from "../data/seed";
import type {
  Appointment,
  ChangeAction,
  ChatContext,
  ChatMessage,
  ChatState,
  DbState,
  Proposal,
  ProposalStatus,
} from "../types";
import { splitStart } from "./dates";
import { validateSlot } from "./schedule";

const DB_KEY = "shifacare.db.v1";
const SESSION_KEY = "shifacare.session.v1";

function load(): DbState {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw) as DbState;
  } catch {
    /* fall through to seed */
  }
  return seedState();
}

let state: DbState = load();
const listeners = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(state));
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

export function bookAppointment(
  patientId: string,
  doctorId: string,
  start: string,
  reason: string,
  by: string,
): ActionResult {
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
  commit(next);
  return { ok: true, value: appt };
}

export function rescheduleAppointment(appointmentId: number, newStart: string, by: string): ActionResult {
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
  commit(next);
  return { ok: true, value: updated };
}

export function cancelAppointment(appointmentId: number, by: string): ActionResult {
  const appt = state.appointments.find((a) => a.id === appointmentId);
  if (!appt || appt.status !== "BOOKED") return { ok: false, error: "That appointment is no longer active.", code: "GONE" };
  const updated: Appointment = { ...appt, status: "CANCELLED" };
  let next: DbState = {
    ...state,
    appointments: state.appointments.map((a) => (a.id === appt.id ? updated : a)),
  };
  next = addLog(next, appt.id, "CANCELLED", by, appt.start, undefined);
  commit(next);
  return { ok: true, value: updated };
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
