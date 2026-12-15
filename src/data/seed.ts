import type { Appointment, DaySetting, DbState, Doctor, User } from "../types";

export const DOCTORS: Doctor[] = [
  {
    id: "nadia",
    name: "Dr. Nadia Rehman",
    short: "Dr. Nadia",
    speciality: "General Physician",
    days: [1, 2, 3, 4, 5],
    startTime: "10:00",
    endTime: "13:00",
    color: "#0f766e",
  },
  {
    id: "kashif",
    name: "Dr. Kashif Mir",
    short: "Dr. Kashif",
    speciality: "Dentist",
    days: [1, 3, 5],
    startTime: "15:00",
    endTime: "18:00",
    color: "#7c3aed",
  },
  {
    id: "amna",
    name: "Dr. Amna Farooq",
    short: "Dr. Amna",
    speciality: "Paediatrician (children)",
    days: [2, 4],
    startTime: "11:00",
    endTime: "14:00",
    color: "#db2777",
  },
];

export const USERS: User[] = [
  { id: "reception", email: "reception@shifacare.example", password: "Demo123!", name: "Reception", role: "reception" },
  { id: "bilal", email: "bilal@shifacare.example", password: "Demo123!", name: "Bilal Hassan", role: "patient" },
  { id: "usama", email: "usama@shifacare.example", password: "Demo123!", name: "Usama Tariq", role: "patient" },
  { id: "rabia", email: "rabia@shifacare.example", password: "Demo123!", name: "Rabia Anwar", role: "patient" },
  { id: "hira", email: "hira@shifacare.example", password: "Demo123!", name: "Hira Siddiqui", role: "patient" },
  { id: "d-nadia", email: "nadia@shifacare.example", password: "Demo123!", name: "Dr. Nadia Rehman", role: "doctor", doctorId: "nadia" },
  { id: "d-kashif", email: "kashif@shifacare.example", password: "Demo123!", name: "Dr. Kashif Mir", role: "doctor", doctorId: "kashif" },
  { id: "d-amna", email: "amna@shifacare.example", password: "Demo123!", name: "Dr. Amna Farooq", role: "doctor", doctorId: "amna" },
];

export function seedAppointments(): Appointment[] {
  return [
    { id: 1, doctorId: "nadia", patientId: "bilal", start: "2026-12-17T11:00", status: "BOOKED", reason: "General check-up" },
    { id: 2, doctorId: "kashif", patientId: "usama", start: "2026-12-16T16:00", status: "BOOKED", reason: "Dental check-up" },
    { id: 3, doctorId: "amna", patientId: "rabia", start: "2026-12-17T11:00", status: "BOOKED", reason: "For her child" },
  ];
}

/** The clinic's starting weekly schedule for every doctor (index 0 = Sunday). */
export function defaultAvailability(): Record<string, DaySetting[]> {
  const out: Record<string, DaySetting[]> = {};
  for (const d of DOCTORS) {
    out[d.id] = Array.from({ length: 7 }, (_, wd) => ({
      enabled: d.days.includes(wd),
      start: d.startTime,
      end: d.endTime,
    }));
  }
  return out;
}

export function seedState(prev?: Pick<DbState, "simulateAiFailure">): DbState {
  return {
    appointments: seedAppointments(),
    changelog: [],
    chats: {},
    notifications: [],
    availability: defaultAvailability(),
    daysOff: [],
    patients: [],
    nextPatientId: 1,
    nextDayOffId: 1,
    nextAppointmentId: 4,
    nextLogId: 1,
    nextNotificationId: 1,
    simulateAiFailure: prev?.simulateAiFailure ?? false,
  };
}

// Patients added by reception live in the saved data; the store registers them here so lookups work everywhere.
let extraUsers: User[] = [];
export function registerPatients(list: User[]) {
  extraUsers = list;
}

export function allUsers(): User[] {
  return [...USERS, ...extraUsers];
}

export function allPatients(): User[] {
  return allUsers().filter((u) => u.role === "patient");
}

export function userById(id: string): User | undefined {
  return allUsers().find((u) => u.id === id);
}

export function doctorById(id: string): Doctor {
  const d = DOCTORS.find((x) => x.id === id);
  if (!d) throw new Error(`Unknown doctor ${id}`);
  return d;
}
