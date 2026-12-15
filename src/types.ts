export type Role = "reception" | "patient" | "doctor";

export interface User {
  id: string;
  email: string;
  password: string;
  name: string;
  role: Role;
  doctorId?: string;
}

export interface Doctor {
  id: string;
  name: string;
  short: string; // "Dr. Nadia"
  speciality: string;
  days: number[]; // 0 = Sunday
  startTime: string;
  endTime: string;
  color: string;
}

export type AppointmentStatus = "BOOKED" | "CANCELLED";

export interface Appointment {
  id: number;
  doctorId: string;
  patientId: string;
  start: string; // YYYY-MM-DDTHH:mm
  status: AppointmentStatus;
  reason: string;
}

export type ChangeAction = "BOOKED" | "RESCHEDULED" | "CANCELLED";

export interface ChangeLogEntry {
  id: number;
  appointmentId: number;
  action: ChangeAction;
  oldStart?: string;
  newStart?: string;
  by: string; // "patient" | "reception" | "system"
  byName: string;
  time: string; // clinic time label e.g. "2026-12-15 09:04"
}

export type ProposalType = "BOOK" | "RESCHEDULE" | "CANCEL";
export type ProposalStatus = "pending" | "confirmed" | "declined" | "superseded" | "failed";

export interface Proposal {
  id: string;
  type: ProposalType;
  status: ProposalStatus;
  appointmentId?: number;
  doctorId: string;
  oldStart?: string;
  newStart?: string;
  reason?: string;
}

export interface SlotOption {
  doctorId: string;
  start: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  ts: number;
  tone?: "default" | "error" | "warning" | "success" | "emergency";
  proposal?: Proposal;
  options?: SlotOption[]; // clickable slot buttons
  chips?: string[]; // clickable quick replies
}

export interface ChatContext {
  // what the assistant is currently working on, so follow-ups ("11:30 is fine") work
  intent?: "BOOK" | "RESCHEDULE" | "CANCEL";
  doctorId?: string;
  appointmentId?: number;
  date?: string;
  time?: string;
  offered?: SlotOption[];
  awaiting?: "doctor" | "appointment" | "date" | "time" | "slot";
  candidateAppointmentIds?: number[];
}

export interface ChatState {
  messages: ChatMessage[];
  context: ChatContext;
}

export type NotificationKind = "BOOKED" | "RESCHEDULED" | "CANCELLED" | "REMINDER";

export interface AppNotification {
  id: number;
  userId: string; // recipient
  kind: NotificationKind;
  title: string;
  body: string;
  ts: number;
  read: boolean;
  appointmentId?: number;
  key?: string; // used to de-duplicate reminders
}

export interface DbState {
  appointments: Appointment[];
  changelog: ChangeLogEntry[];
  chats: Record<string, ChatState>;
  notifications: AppNotification[];
  nextAppointmentId: number;
  nextLogId: number;
  nextNotificationId: number;
  simulateAiFailure: boolean;
}
