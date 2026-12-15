// Build-time settings only. Nothing about the clinic itself (name, doctors, hours, today's date,
// appointments) lives in the frontend: all of that is loaded from the API.
const env = import.meta.env as Record<string, string | undefined>;

/** Base URL of the ShifaCare API, e.g. https://your-api.up.railway.app (no trailing slash needed). */
export const API_URL = (env.VITE_API_URL ?? "").trim().replace(/\/+$/, "");

/** How often screens refresh from the API (milliseconds). */
export const POLL_MS = Number(env.VITE_POLL_MS) || 6000;

/** Patients get a reminder notification for appointments within this many days of the clinic date. */
export const REMINDER_DAYS = Number(env.VITE_REMINDER_DAYS) || 3;

/** Shows the one-click demo account buttons on the login page (set to "false" to hide them). */
export const SHOW_DEMO_LOGINS = env.VITE_SHOW_DEMO_LOGINS !== "false";
