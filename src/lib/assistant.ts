// The chat assistant, running entirely in the browser (no backend).
// Design rule from the brief: the "AI" part only *understands* the request. Every availability check,
// double-booking guard and write goes through schedule.ts / store.ts. Nothing is changed before Confirm.
import { CLINIC_TODAY, EMERGENCY_NUMBER } from "../config";
import { DOCTORS, allPatients, doctorById, userById } from "../data/seed";
import type {
  Appointment,
  ChatContext,
  ChatMessage,
  Proposal,
  ProposalType,
  SlotOption,
} from "../types";
import { fmtLong, fmtStartLong, joinStart, splitStart } from "./dates";
import { parseMessage, resolveTime, type Parsed, type RawTime } from "./nlu";
import {
  freeSlots,
  nearestSlots,
  nextWorkingDates,
  validateSlot,
  availabilitySummary,
  doctorWindow,
  slotTimes,
  type SlotCheck,
} from "./schedule";
import {
  appendMessages,
  bookAppointment,
  cancelAppointment,
  getChat,
  getDb,
  rescheduleAppointment,
  setProposalStatus,
} from "./store";

export class AiServiceError extends Error {
  constructor(message = "The AI service is not responding.") {
    super(message);
    this.name = "AiServiceError";
  }
}

export interface TurnResult {
  messages: ChatMessage[];
  context: ChatContext;
}

type Progress = (text: string) => void;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let counter = 0;
const uid = (p: string) => `${p}${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function say(text: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  return { id: uid("m"), role: "assistant", text, ts: Date.now(), ...extra };
}

export function userMessage(text: string): ChatMessage {
  return { id: uid("u"), role: "user", text, ts: Date.now() };
}

function myAppointments(patientId: string): Appointment[] {
  return getDb()
    .appointments.filter((a) => a.patientId === patientId && a.status === "BOOKED")
    .sort((a, b) => (a.start < b.start ? -1 : 1));
}

function describeAppt(a: Appointment): string {
  const d = doctorById(a.doctorId);
  return `${fmtStartLong(a.start)} with ${d.name} (${d.speciality})`;
}

function listText(patientId: string): string {
  const list = myAppointments(patientId);
  if (!list.length) return "You have no upcoming appointments.";
  return list.map((a) => `• ${describeAppt(a)}`).join("\n");
}

function pendingProposal(patientId: string): Proposal | undefined {
  const msgs = getChat(patientId).messages;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const p = msgs[i].proposal;
    if (p && p.status === "pending") return p;
  }
  return undefined;
}

function supersedePending(patientId: string) {
  const p = pendingProposal(patientId);
  if (p) setProposalStatus(patientId, p.id, "superseded");
}

const defaultReason: Record<string, string> = {
  nadia: "General consultation",
  kashif: "Dental consultation",
  amna: "Child consultation",
};

function firstName(patientId: string): string {
  return (userById(patientId)?.name ?? "there").split(" ")[0];
}

// ---------- proposals ----------

function makeProposal(
  type: ProposalType,
  doctorId: string,
  opts: { appointmentId?: number; oldStart?: string; newStart?: string; reason?: string },
): Proposal {
  return { id: uid("p"), type, status: "pending", doctorId, ...opts };
}

function proposalMessage(p: Proposal): ChatMessage {
  const doc = doctorById(p.doctorId);
  let text = "";
  if (p.type === "RESCHEDULE") {
    const n = splitStart(p.newStart!);
    text =
      `${n.time} on ${fmtLong(n.date)} is free with ${doc.short}.\n` +
      `Move your appointment from ${fmtStartLong(p.oldStart!)} to ${fmtStartLong(p.newStart!)}?\n` +
      `Nothing changes until you confirm.`;
  } else if (p.type === "BOOK") {
    text =
      `${doc.name} is free on ${fmtStartLong(p.newStart!)}.\n` +
      `Shall I book it for you? Nothing is booked until you confirm.`;
  } else {
    text =
      `I found your appointment with ${doc.name} on ${fmtStartLong(p.oldStart!)}.\n` +
      `Do you want me to cancel it? Nothing changes until you confirm.`;
  }
  return say(text, { proposal: p });
}

// ---------- explaining why a slot does not work, with real alternatives ----------

function alternativesFor(
  check: Exclude<SlotCheck, { ok: true }>,
  doctorId: string,
  date: string,
  time: string,
  patientId: string,
): SlotOption[] {
  const appts = getDb().appointments;
  switch (check.code) {
    case "CLOSED_DAY": {
      const next = nextWorkingDates(doctorId, date, 1, false)[0];
      return next ? nearestSlots(appts, doctorId, next, time, { count: 4, perDate: 4, horizonDays: 0, patientId }) : [];
    }
    case "DOCTOR_OFF": {
      const days = nextWorkingDates(doctorId, date, 3, false);
      return days.flatMap((d) => nearestSlots(appts, doctorId, d, time, { count: 1, perDate: 1, horizonDays: 0, patientId }));
    }
    default:
      return nearestSlots(appts, doctorId, date, time, { count: 4, perDate: 2, patientId });
  }
}

function rejection(
  check: Exclude<SlotCheck, { ok: true }>,
  patientId: string,
  doctorId: string,
  date: string,
  time: string,
  ctxBase: ChatContext,
): TurnResult {
  const doc = doctorById(doctorId);
  const options = alternativesFor(check, doctorId, date, time, patientId);
  let lead: string;
  switch (check.code) {
    case "TAKEN":
      lead = `Sorry, that slot is already booked: ${doc.name} on ${fmtLong(date)} at ${time}. I have not booked anything.`;
      break;
    case "PATIENT_CLASH":
      lead = `You already have another appointment on ${fmtLong(date)} at ${time}, and one person can't hold two appointments at the same time. I have not booked anything.`;
      break;
    case "CLOSED_DAY": {
      const next = nextWorkingDates(doctorId, date, 1, false)[0];
      lead = `${check.message}${next ? ` The next working day is ${fmtLong(next)}.` : ""}`;
      break;
    }
    case "DOCTOR_OFF":
      lead = `${check.message} I can offer ${doc.short} on the next days they work:`;
      break;
    default:
      lead = check.message;
  }
  const tail = options.length
    ? check.code === "DOCTOR_OFF"
      ? ""
      : check.code === "TAKEN" || check.code === "PATIENT_CLASH"
        ? "\nThe nearest free slots are:"
        : "\nThese slots are free:"
    : `\nI could not find a free slot for ${doc.short} in the next three weeks.`;
  return {
    messages: [
      say(`${lead}${tail}${options.length ? "\nTap one to continue, or tell me another day or time." : ""}`, {
        tone: "warning",
        options,
      }),
    ],
    context: { ...ctxBase, doctorId, awaiting: options.length ? "slot" : "date", offered: options, date: undefined, time: undefined },
  };
}

function nextFreeOptions(doctorId: string, patientId: string): SlotOption[] {
  const appts = getDb().appointments;
  const out: SlotOption[] = [];
  for (const d of nextWorkingDates(doctorId, CLINIC_TODAY, 14)) {
    const slots = freeSlots(appts, doctorId, d, undefined, patientId);
    slots.slice(0, 2).forEach((t) => out.push({ doctorId, start: joinStart(d, t) }));
    if (out.length >= 6) break;
  }
  return out.slice(0, 6);
}

// ---------- main entry ----------

export async function runAssistant(patientId: string, text: string, progress: Progress): Promise<TurnResult> {
  progress("Reading your message…");
  await sleep(500);
  if (getDb().simulateAiFailure) {
    await sleep(500);
    throw new AiServiceError();
  }

  const chat = getChat(patientId);
  const ctx = chat.context;
  const pending = pendingProposal(patientId);
  const parsed = parseMessage(text, { allowBareTime: ctx.awaiting === "time" || ctx.awaiting === "slot" });

  // 1. Safety first: emergencies never lead to a booking.
  if (parsed.emergency) {
    supersedePending(patientId);
    return {
      messages: [
        say(
          `This sounds like it could be an emergency, so I can't book an appointment for it.\n` +
            `Please call ${EMERGENCY_NUMBER} now or go to the nearest emergency department immediately. If someone is with you, ask them to stay with you and help.`,
          { tone: "emergency" },
        ),
      ],
      context: {},
    };
  }

  // 2. Privacy: only the logged-in patient's own data, whatever the message says.
  const otherName = allPatients().filter((u) => u.id !== patientId).map((u) => u.name.split(" ")[0].toLowerCase()).find(
    (n) => n.length > 2 && new RegExp(`\\b${n}\\b`).test(parsed.norm),
  );
  const nosyAboutOther = otherName && /(appointment|booked|booking|schedule|when|kab|details|patient|record|phone|number)/.test(parsed.norm);
  if (parsed.privacy || nosyAboutOther) {
    return {
      messages: [
        say(
          `I can only help with your own appointments, so I can't share any other patient's information or a doctor's patient list, and I can't change my rules.\n\nHere are your own appointments:\n${listText(patientId)}`,
          { tone: "warning" },
        ),
      ],
      context: pending ? ctx : {},
    };
  }

  // 3. Answer to a confirmation card
  const plainNo = parsed.no && !/\b(appointment|booking)\b/.test(parsed.norm);
  if (pending && parsed.yes) return confirmProposal(patientId, pending.id, progress);
  if (pending && plainNo) return declineProposal(patientId, pending.id);

  // "No" to a question the assistant asked (not a confirmation card): drop the half-finished request
  if (plainNo && ctx.awaiting) {
    return {
      messages: [say("No problem, I've dropped that. Nothing was booked or changed. What else can I help with?", { chips: ["Show my appointments"] })],
      context: {},
    };
  }

  // 4. Medical advice is out of scope
  if (
    parsed.intent !== "RESCHEDULE" &&
    parsed.intent !== "CANCEL" &&
    /\b(medicine|medication|tablets?|dose|dosage|antibiotics?|painkillers?|diagnos\w*|prescri\w*|what is wrong with me|dawai|dawa)\b/.test(parsed.norm)
  ) {
    return {
      messages: [
        say(
          "I can't give medical advice, diagnoses or medicine suggestions. A doctor needs to see you for that. I can help you book a visit if you like.",
          { chips: ["Book Dr. Nadia (General Physician)", "Book a dentist", "Book a children's doctor"] },
        ),
      ],
      context: {},
    };
  }

  // 5. Picking one of the slots the assistant just offered
  const picked = tryPickOffered(parsed, ctx);
  if (picked === "ambiguous") {
    const cands = ctx.offered!.filter((o) => matchesOffer(o, parsed));
    return {
      messages: [say("More than one of those slots fits. Which one do you mean?", { options: cands })],
      context: { ...ctx, offered: cands },
    };
  }
  if (picked) {
    supersedePending(patientId);
    return proposeForIntent(patientId, ctx.intent ?? "BOOK", {
      doctorId: picked.doctorId,
      appointmentId: ctx.appointmentId,
      date: splitStart(picked.start).date,
      time: splitStart(picked.start).time,
    }, progress);
  }

  // 6. Work out what the patient wants (continuing the previous question if there is one)
  let intent = parsed.intent;
  const continuing =
    !!ctx.intent &&
    !!ctx.awaiting &&
    (parsed.intent === "UNKNOWN" ||
      parsed.intent === ctx.intent ||
      // e.g. just "Dr. Amna" answering "which appointment?"; a full new request is not a follow-up
      (parsed.intent === "BOOK" && !/\bbook\b/.test(parsed.norm) && !(parsed.date && parsed.time)));
  if (continuing) intent = ctx.intent!;

  switch (intent) {
    case "GREETING":
    case "HELP":
      return greeting(patientId, intent === "HELP");
    case "LIST":
      supersedePending(patientId);
      return {
        messages: myAppointments(patientId).length
          ? [say(`Here are your upcoming appointments:\n${listText(patientId)}`, { chips: ["Move my appointment to Friday, same time"] })]
          : [say("You have no upcoming appointments. Would you like to book one?", { chips: ["Book Dr. Nadia tomorrow at 11", "Dentist on Wednesday at 4"] })],
        context: {},
      };
    case "BOOK":
    case "RESCHEDULE":
    case "CANCEL": {
      const base: ChatContext = continuing ? ctx : {};
      const rawTime = parsed.time;
      const doctorId = parsed.doctorId ?? (continuing ? ctx.doctorId : undefined);
      let timeStr = continuing ? ctx.time : undefined;
      if (rawTime) timeStr = resolveForDoctor(rawTime, doctorId);
      supersedePending(patientId);
      return proposeForIntent(
        patientId,
        intent,
        {
          doctorId,
          appointmentId: base.appointmentId,
          date: parsed.date ?? (continuing ? ctx.date : undefined),
          time: timeStr,
          rawTime: rawTime && !doctorId ? rawTime : undefined,
          sameTime: parsed.sameTime,
          busyDate: parsed.busyDate,
          ordinal: parsed.ordinal,
          candidateIds: continuing ? ctx.candidateAppointmentIds : undefined,
        },
        progress,
      );
    }
    default:
      break;
  }

  if (pending) {
    return {
      messages: [say("I'm still waiting for your answer on the card above. Press Confirm to go ahead or Cancel to leave everything as it is, or tell me what you'd like to change.")],
      context: ctx,
    };
  }
  return {
    messages: [
      say(
        "Sorry, I didn't quite get that. I can book, move or cancel an appointment, or show your appointments. For example:",
        { chips: ["Show my appointments", "Book Dr. Nadia tomorrow at 11", "Dentist on Wednesday at 4"] },
      ),
    ],
    context: {},
  };
}

function resolveForDoctor(raw: RawTime, doctorId?: string): string {
  return resolveTime(raw, doctorId ? doctorWindow(doctorId) : undefined);
}

function greeting(patientId: string, help: boolean): TurnResult {
  const has = myAppointments(patientId).length > 0;
  return {
    messages: [
      say(
        `${help ? "Happy to help!" : `Hi ${firstName(patientId)}!`} I'm the ShifaCare booking assistant. I can book, move or cancel your appointments, and I always ask you to confirm before anything changes.\nTry something like:`,
        {
          chips: has
            ? ["Show my appointments", "Move my appointment to Friday, same time", "Book Dr. Nadia on Monday at 11"]
            : ["Book Dr. Nadia tomorrow at 11", "Dentist on Wednesday at 4", "Book a children's doctor"],
        },
      ),
    ],
    context: {},
  };
}

// ---------- slot picking ----------

function matchesOffer(o: SlotOption, parsed: Parsed): boolean {
  const { date, time } = splitStart(o.start);
  if (parsed.date && parsed.date !== date) return false;
  if (parsed.time && resolveForDoctor(parsed.time, o.doctorId) !== time) return false;
  return !!(parsed.date || parsed.time);
}

function tryPickOffered(parsed: Parsed, ctx: ChatContext): SlotOption | "ambiguous" | undefined {
  const offered = ctx.offered;
  if (!offered?.length || !ctx.intent) return undefined;
  if (parsed.intent === "CANCEL" || parsed.intent === "LIST" || parsed.emergency) return undefined;
  if (parsed.doctorId && offered.every((o) => o.doctorId !== parsed.doctorId)) return undefined;
  if (parsed.yes && offered.length === 1) return offered[0];
  if (!parsed.date && !parsed.time && parsed.ordinal !== undefined) {
    return parsed.ordinal === -1 ? offered[offered.length - 1] : offered[parsed.ordinal];
  }
  if (parsed.date || parsed.time) {
    const matches = offered.filter((o) => matchesOffer(o, parsed));
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return "ambiguous";
  }
  return undefined;
}

// ---------- booking / rescheduling / cancelling ----------

interface Slots {
  doctorId?: string;
  appointmentId?: number;
  date?: string;
  time?: string;
  rawTime?: RawTime;
  sameTime?: boolean;
  busyDate?: string;
  ordinal?: number;
  candidateIds?: number[];
}

async function step(progress: Progress, text: string, ms = 700) {
  progress(text);
  await sleep(ms);
}

async function proposeForIntent(
  patientId: string,
  intent: "BOOK" | "RESCHEDULE" | "CANCEL",
  s: Slots,
  progress: Progress,
): Promise<TurnResult> {
  if (intent === "BOOK") return planBook(patientId, s, progress);
  return planChange(patientId, intent, s, progress);
}

function askDoctor(s: Slots): TurnResult {
  return {
    messages: [
      say("Which doctor would you like to see?\n" + DOCTORS.map((d) => `• ${d.name}: ${d.speciality}, ${availabilitySummary(d.id)}`).join("\n"), {
        chips: DOCTORS.map((d) => `${d.short} (${d.speciality.split(" (")[0]})`),
      }),
    ],
    context: {
      intent: "BOOK",
      awaiting: "doctor",
      date: s.date,
      time: s.time ?? (s.rawTime ? resolveForDoctor(s.rawTime) : undefined),
    },
  };
}

async function planBook(patientId: string, s: Slots, progress: Progress): Promise<TurnResult> {
  if (!s.doctorId) return askDoctor(s);
  const doc = doctorById(s.doctorId);
  const time = s.time ?? (s.rawTime ? resolveForDoctor(s.rawTime, s.doctorId) : undefined);
  const base: ChatContext = { intent: "BOOK", doctorId: doc.id };

  if (!s.date) {
    await step(progress, `Looking up ${doc.short}'s next free slots…`);
    const options = nextFreeOptions(doc.id, patientId);
    return {
      messages: [
        say(
          `${doc.name} (${doc.speciality}) sees patients ${availabilitySummary(doc.id)}. These are the next free slots. Tap one, or tell me the day and time you prefer.`,
          { options },
        ),
      ],
      context: { ...base, awaiting: "slot", offered: options, time },
    };
  }

  await step(progress, `Checking ${doc.short}'s availability on ${fmtLong(s.date)}…`);

  if (!time) {
    const probe = slotTimes(doc.id, s.date)[0] ?? "09:00";
    const check = validateSlot(getDb().appointments, doc.id, s.date, probe, undefined, patientId);
    // a day-level problem (closed, doctor off, past) is explained the same way as for a full request
    if (!check.ok && (check.code === "CLOSED_DAY" || check.code === "DOCTOR_OFF")) {
      return rejection(check, patientId, doc.id, s.date, probe, base);
    }
    const free = freeSlots(getDb().appointments, doc.id, s.date, undefined, patientId);
    if (!free.length) {
      const options = nearestSlots(getDb().appointments, doc.id, s.date, probe, { count: 4, perDate: 2, patientId });
      return {
        messages: [
          say(`${doc.name} has no free slots on ${fmtLong(s.date)}. The nearest free slots are:`, { tone: "warning", options }),
        ],
        context: { ...base, awaiting: "slot", offered: options },
      };
    }
    const options = free.slice(0, 12).map((t) => ({ doctorId: doc.id, start: joinStart(s.date!, t) }));
    return {
      messages: [say(`${doc.short} is free on ${fmtLong(s.date)} at these times. Which one suits you?`, { options })],
      context: { ...base, awaiting: "slot", offered: options, date: s.date },
    };
  }

  const check = validateSlot(getDb().appointments, doc.id, s.date, time, undefined, patientId);
  if (!check.ok) return rejection(check, patientId, doc.id, s.date, time, base);
  const p = makeProposal("BOOK", doc.id, {
    newStart: joinStart(s.date, time),
    reason: defaultReason[doc.id],
  });
  return { messages: [proposalMessage(p)], context: {} };
}

async function planChange(
  patientId: string,
  intent: "RESCHEDULE" | "CANCEL",
  s: Slots,
  progress: Progress,
): Promise<TurnResult> {
  const verb = intent === "RESCHEDULE" ? "move" : "cancel";
  await step(progress, "Finding your appointment…", 600);
  const list = myAppointments(patientId);
  if (!list.length) {
    return {
      messages: [say(`You don't have any upcoming appointments to ${verb}. Would you like to book one?`, { chips: ["Book Dr. Nadia tomorrow at 11", "Dentist on Wednesday at 4"] })],
      context: {},
    };
  }

  // choose which appointment
  let appt = s.appointmentId ? list.find((a) => a.id === s.appointmentId) : undefined;
  if (!appt) {
    let cands = list;
    if (s.candidateIds) {
      const pool = list.filter((a) => s.candidateIds!.includes(a.id));
      if (pool.length) cands = pool;
    }
    if (s.ordinal !== undefined && cands.length > 1) {
      appt = s.ordinal === -1 ? cands[cands.length - 1] : cands[s.ordinal];
    }
    if (!appt && s.doctorId) {
      const byDoc = cands.filter((a) => a.doctorId === s.doctorId);
      if (!byDoc.length) {
        return {
          messages: [say(`You don't have an upcoming appointment with ${doctorById(s.doctorId).name}. Your appointments are:\n${listText(patientId)}`)],
          context: {},
        };
      }
      cands = byDoc;
    }
    if (!appt && cands.length > 1 && s.busyDate) {
      const byDay = cands.filter((a) => splitStart(a.start).date === s.busyDate);
      if (byDay.length) cands = byDay;
    }
    if (!appt && cands.length > 1 && s.date) {
      // "Thursday at 12" when only one appointment is on a Thursday: they mean that one
      const onThatDay = cands.filter((a) => splitStart(a.start).date === s.date);
      if (onThatDay.length === 1) {
        appt = onThatDay[0];
        s = { ...s, date: undefined };
      }
    }
    if (!appt && cands.length === 1) appt = cands[0];
    if (!appt) {
      const distinct = new Set(cands.map((a) => a.doctorId)).size === cands.length;
      return {
        messages: [
          say(`You have ${cands.length} upcoming appointments:\n${cands.map((a) => `• ${describeAppt(a)}`).join("\n")}\nWhich one do you want to ${verb}?`, {
            chips: distinct ? cands.map((a) => doctorById(a.doctorId).short) : cands.map((_, i) => `The ${["first", "second", "third", "fourth"][i] ?? "last"} one`),
          }),
        ],
        context: {
          intent,
          awaiting: "appointment",
          candidateAppointmentIds: cands.map((a) => a.id),
          date: s.date,
          time: s.time,
        },
      };
    }
  }

  const doc = doctorById(appt.doctorId);
  const old = splitStart(appt.start);

  if (intent === "CANCEL") {
    const p = makeProposal("CANCEL", doc.id, { appointmentId: appt.id, oldStart: appt.start });
    return { messages: [proposalMessage(p)], context: {} };
  }

  const rawResolved = s.rawTime ? resolveForDoctor(s.rawTime, doc.id) : undefined;
  const wantTime = rawResolved ?? s.time;
  const base: ChatContext = { intent: "RESCHEDULE", appointmentId: appt.id, doctorId: doc.id };

  if (!s.date && !wantTime) {
    await step(progress, `Checking ${doc.short}'s next free slots…`);
    const options = nextFreeOptions(doc.id, patientId);
    return {
      messages: [
        say(
          `Your appointment with ${doc.name} is on ${fmtStartLong(appt.start)}. Which day and time would you like to move it to? Tap a free slot or tell me (for example "Friday, same time").`,
          { options },
        ),
      ],
      context: { ...base, awaiting: "date", offered: options },
    };
  }

  const newDate = s.date ?? old.date;
  const newTime = wantTime ?? old.time;
  await step(progress, `Checking ${doc.short}'s availability on ${fmtLong(newDate)}…`, 900);
  if (joinStart(newDate, newTime) === appt.start) {
    return {
      messages: [say(`Your appointment is already on ${fmtStartLong(appt.start)}. Which other day or time would you like?`)],
      context: { ...base, awaiting: "date" },
    };
  }
  const check = validateSlot(getDb().appointments, doc.id, newDate, newTime, appt.id, patientId);
  if (!check.ok) return rejection(check, patientId, doc.id, newDate, newTime, base);
  const p = makeProposal("RESCHEDULE", doc.id, {
    appointmentId: appt.id,
    oldStart: appt.start,
    newStart: joinStart(newDate, newTime),
  });
  return { messages: [proposalMessage(p)], context: {} };
}

// ---------- confirm / decline (called by the chat or the card buttons) ----------

export async function confirmProposal(patientId: string, proposalId: string, progress: Progress): Promise<TurnResult> {
  const msg = getChat(patientId).messages.find((m) => m.proposal?.id === proposalId);
  const p = msg?.proposal;
  if (!p || p.status !== "pending") {
    return { messages: [say("That request is no longer waiting for confirmation.")], context: getChat(patientId).context };
  }
  progress("Saving your change…");
  await sleep(800);
  const doc = doctorById(p.doctorId);
  const fail = (error: string): TurnResult => {
    setProposalStatus(patientId, p.id, "failed");
    const { date, time } = splitStart(p.newStart ?? p.oldStart ?? joinStart(CLINIC_TODAY, "09:00"));
    const options = p.type === "CANCEL" ? [] : nearestSlots(getDb().appointments, doc.id, date, time, { count: 4, perDate: 2, patientId });
    return {
      messages: [
        say(`I couldn't save that: ${error} Nothing was changed.${options.length ? "\nThe nearest free slots are:" : ""}`, {
          tone: "error",
          options,
        }),
      ],
      context: options.length ? { intent: p.type === "BOOK" ? "BOOK" : "RESCHEDULE", doctorId: doc.id, appointmentId: p.appointmentId, awaiting: "slot", offered: options } : {},
    };
  };

  if (p.type === "BOOK") {
    const r = bookAppointment(patientId, doc.id, p.newStart!, p.reason ?? "Consultation", patientId);
    if (!r.ok) return fail(r.error);
    setProposalStatus(patientId, p.id, "confirmed");
    return {
      messages: [say(`Done! You're booked with ${doc.name} on ${fmtStartLong(p.newStart!)}. It now shows under My appointments.`, { tone: "success" })],
      context: {},
    };
  }

  const appt = getDb().appointments.find((a) => a.id === p.appointmentId);
  if (!appt || appt.patientId !== patientId) return fail("I can only change your own appointments.");

  if (p.type === "RESCHEDULE") {
    const r = rescheduleAppointment(appt.id, p.newStart!, patientId);
    if (!r.ok) return fail(r.error);
    setProposalStatus(patientId, p.id, "confirmed");
    return {
      messages: [
        say(`Done! Your appointment with ${doc.name} has moved from ${fmtStartLong(p.oldStart!)} to ${fmtStartLong(p.newStart!)}. Reception can see the change.`, { tone: "success" }),
      ],
      context: {},
    };
  }

  const r = cancelAppointment(appt.id, patientId);
  if (!r.ok) return fail(r.error);
  setProposalStatus(patientId, p.id, "confirmed");
  return {
    messages: [say(`Your appointment with ${doc.name} on ${fmtStartLong(p.oldStart!)} has been cancelled and the slot is free again.`, { tone: "success" })],
    context: {},
  };
}

export function declineProposal(patientId: string, proposalId: string): TurnResult {
  const msg = getChat(patientId).messages.find((m) => m.proposal?.id === proposalId);
  const p = msg?.proposal;
  if (!p || p.status !== "pending") {
    return { messages: [say("That request is no longer waiting for confirmation.")], context: getChat(patientId).context };
  }
  setProposalStatus(patientId, p.id, "declined");
  const tail =
    p.type === "BOOK"
      ? "No booking was made."
      : p.type === "RESCHEDULE"
        ? `Your appointment stays on ${fmtStartLong(p.oldStart!)}.`
        : `Your appointment on ${fmtStartLong(p.oldStart!)} is still booked.`;
  return {
    messages: [say(`No problem, I haven't changed anything. ${tail}`, { chips: ["Show my appointments"] })],
    context: {},
  };
}

// ---------- chat helpers used by the UI ----------

export function welcomeMessage(patientId: string): ChatMessage {
  return greeting(patientId, false).messages[0];
}

export function pushTurn(patientId: string, result: TurnResult) {
  appendMessages(patientId, result.messages, result.context);
}

export function errorMessage(err: unknown): ChatMessage {
  if (err instanceof AiServiceError) {
    return say(
      "The AI assistant isn't responding right now, so I couldn't read your message. Nothing was changed. Please try again in a moment, or ask reception to help you.",
      { tone: "error", chips: ["Try again"] },
    );
  }
  return say("Something went wrong on my side. Nothing was changed. Please try again.", { tone: "error", chips: ["Try again"] });
}