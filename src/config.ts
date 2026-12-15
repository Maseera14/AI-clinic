// Single place where the demo "today" lives. Organizers can change it with
// VITE_CLINIC_TODAY / VITE_CLINIC_NOW_TIME (see .env.example); nothing else reads a date.
const env = import.meta.env as Record<string, string | undefined>;

export const CLINIC_TODAY = env.VITE_CLINIC_TODAY || "2026-12-15"; // Tue 15 December 2026
export const CLINIC_NOW_TIME = env.VITE_CLINIC_NOW_TIME || "09:00"; // Asia/Karachi

export const SLOT_MINUTES = 30;
export const CLINIC_NAME = "ShifaCare Family Clinic";
export const CLINIC_CITY = "Islamabad";
export const EMERGENCY_NUMBER = "1122";

/** Patients get a reminder notification for appointments within this many days. */
export const REMINDER_DAYS = 3;
