// Shapes returned by the ShifaCare API.

export type Role = "PATIENT" | "RECEPTION" | "DOCTOR";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export type ChangeAction = "BOOKED" | "RESCHEDULED" | "CANCELLED";

export interface HistoryEntry {
  id: string;
  action: ChangeAction;
  summary: string;
  oldStart: string | null;
  newStart: string | null;
  createdAt: string;
}

export interface Appointment {
  id: string;
  status: "BOOKED" | "CANCELLED";
  reason: string | null;
  forChild: boolean;
  patientId: string;
  patientName: string;
  patientLabel: string;
  phone: string | null;
  walkIn: boolean;
  doctorId: string;
  doctorName: string;
  speciality: string;
  /** ISO with the clinic offset, e.g. 2026-12-17T11:00:00+05:00 */
  startAt: string;
  timeLabel: string;
  shortLabel: string;
  listLabel: string;
  fullLabel: string;
  history: HistoryEntry[];
}

export interface DoctorSchedule {
  dayOfWeek: number;
  day: string;
  start: string;
  end: string;
}

export interface ClinicDoctor {
  id: string;
  name: string;
  speciality: string;
  workingDays: string;
  hours: string;
  lastSlot: string;
  schedule: DoctorSchedule[];
}

export interface Clinic {
  name: string;
  city: string;
  banner: string;
  clinicDate: string;
  clinicNow: string;
  timezone: string;
  slotMinutes: number;
  closedDays: string[];
  doctors: ClinicDoctor[];
}

export interface ServerChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export interface Pending {
  id: string;
  type: "BOOK" | "RESCHEDULE" | "CANCEL";
  summary: string;
  doctorId: string;
  doctorName: string;
  startAt: string;
  appointmentId: string | null;
  fullLabel: string;
}

export interface Offer {
  doctorId: string;
  doctorName: string;
  startAt: string;
  fullLabel: string;
  timeLabel: string;
  shortLabel: string;
  listLabel: string;
}

export interface ChatState {
  messages: ServerChatMessage[];
  pending: Pending | null;
  offers: Offer[];
}

export interface ChatResult {
  statuses?: string[];
  userMessage: ServerChatMessage;
  assistantMessage: ServerChatMessage | null;
  pending: Pending | null;
  offers: Offer[];
  appointments?: Appointment[];
  error: string | null;
}

export interface WalkInInput {
  name: string;
  phone: string;
  doctorId: string;
  startAt: string;
  forChild: boolean;
}

export interface WalkInResult {
  ok: boolean;
  message: string;
  patientCreated: boolean;
  patient: { id: string; name: string; phone: string };
  appointment: Appointment;
  appointments: Appointment[];
}

export interface AvailabilityDay {
  dayOfWeek: number;
  day: string;
  start: string;
  end: string;
  lastSlot: string;
}

export interface Availability {
  doctorName: string;
  speciality: string;
  days: AvailabilityDay[];
  free: Offer[];
  closed: Offer[];
  kept?: string[];
  message?: string;
}
