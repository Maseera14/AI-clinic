// Thin client for the ShifaCare API. Every piece of clinic data comes from here.
import { API_URL } from "../config";
import type { Appointment, Availability, ChatResult, ChatState, Clinic, Offer, Role, User, WalkInInput, WalkInResult } from "../types";

const TOKEN_KEY = "shifacare.token";

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  status: number;
  code?: string;
  /** replacement times the server suggests when a booking is refused */
  offers: Offer[];
  constructor(message: string, status = 0, code?: string, offers: Offer[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.offers = offers;
  }
}

let onUnauthorized: (() => void) | null = null;
/** Called when the API says the saved session is no longer valid. */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function toApiError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as { error?: string; code?: string; offers?: Offer[] };
    return new ApiError(body.error || `Request failed (${res.status}).`, res.status, body.code, body.offers ?? []);
  } catch {
    return new ApiError(`Request failed (${res.status}).`, res.status);
  }
}

async function call(path: string, init: RequestInit = {}, auth = true): Promise<Response> {
  if (!API_URL) {
    throw new ApiError("This app isn't connected to a server yet. Set VITE_API_URL to the API address and rebuild.", 0, "NO_API");
  }
  const token = getToken();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.body) headers["Content-Type"] = "application/json";
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0, "NETWORK");
  }
  if (!res.ok) {
    const err = await toApiError(res);
    if (res.status === 401 && auth) onUnauthorized?.();
    throw err;
  }
  return res;
}

async function json<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  return (await call(path, init, auth)).json() as Promise<T>;
}

const post = <T>(path: string, body: unknown = {}) => json<T>(path, { method: "POST", body: JSON.stringify(body) });

export const api = {
  clinic: () => json<Clinic>("clinic", {}, false),

  login: (email: string, password: string) =>
    json<{ token: string; user: User }>("auth/login", { method: "POST", body: JSON.stringify({ email, password }) }, false),
  logout: () => post<{ ok: boolean }>("auth/logout"),
  me: async () => (await json<{ user: User }>("me")).user,

  appointmentsFor: async (role: Role): Promise<Appointment[]> => {
    const path = role === "PATIENT" ? "appointments/mine" : role === "RECEPTION" ? "reception/appointments?status=ALL" : "doctor/appointments";
    return (await json<{ appointments: Appointment[] }>(path)).appointments;
  },

  chat: () => json<ChatState>("chat"),
  confirm: (pendingActionId?: string) => post<ChatResult>("chat/confirm", pendingActionId ? { pendingActionId } : {}),
  decline: (pendingActionId?: string) => post<ChatResult>("chat/decline", pendingActionId ? { pendingActionId } : {}),
  choose: (startAt: string) => post<ChatResult>("chat/choose", { startAt }),

  receptionSlots: (doctorId: string) => json<{ doctorId: string; doctorName: string; free: Offer[] }>(`reception/slots?doctorId=${encodeURIComponent(doctorId)}`),
  walkIn: (input: WalkInInput) => post<WalkInResult>("reception/walk-in", input),

  availability: () => json<Availability>("doctor/availability"),
  saveAvailability: (days: { dayOfWeek: number; start: string; end: string }[]) =>
    json<Availability>("doctor/availability", { method: "PUT", body: JSON.stringify({ days }) }),
  timeOff: (startAt: string, closed: boolean) => post<Availability>("doctor/time-off", { startAt, closed }),

  reset: () => post<{ ok: boolean; message: string; appointments: Appointment[] }>("reception/reset"),

  /** Sends a chat message. The API streams progress ("Checking Dr. Nadia's availability…") as server-sent events. */
  async sendMessage(message: string, onStatus: (text: string) => void): Promise<ChatResult> {
    const res = await call("chat", { method: "POST", body: JSON.stringify({ message }), headers: { Accept: "text/event-stream" } });
    if (!(res.headers.get("content-type") ?? "").includes("event-stream") || !res.body) {
      return (await res.json()) as ChatResult;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let result: ChatResult | null = null;

    const handle = (block: string) => {
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) return;
      let evt: { type?: string; message?: string } & Partial<ChatResult>;
      try {
        evt = JSON.parse(data);
      } catch {
        return;
      }
      if (evt.type === "status" && evt.message) onStatus(evt.message);
      else if (evt.type === "result") result = evt as unknown as ChatResult;
      else if (evt.type === "error") throw new ApiError(evt.message || "The assistant ran into a problem.", 0, "ASSISTANT");
    };

    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? "";
      parts.forEach(handle);
      if (done) break;
    }
    if (buffer.trim()) handle(buffer);
    if (!result) throw new ApiError("The assistant stopped responding before it finished.", 0, "NO_RESULT");
    return result;
  },
};
