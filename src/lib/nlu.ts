// Front-end stand-in for the language model: it only *understands* a message
// (intent, doctor, day, time). It never decides availability or saves anything.
import { CLINIC_TODAY } from "../config";
import { addDays, dow, makeDate } from "./dates";

export type Intent = "BOOK" | "RESCHEDULE" | "CANCEL" | "LIST" | "GREETING" | "HELP" | "UNKNOWN";

export interface RawTime {
  h: number;
  m: number;
  ampm?: "am" | "pm";
  explicit24: boolean;
}

export interface Parsed {
  raw: string;
  norm: string;
  emergency: boolean;
  privacy: boolean;
  yes: boolean;
  no: boolean;
  intent: Intent;
  doctorId?: string;
  date?: string;
  /** a date the patient said they are NOT available (used for "I'm busy on X") */
  busyDate?: string;
  time?: RawTime;
  sameTime: boolean;
  ordinal?: number; // 0-based, -1 = last
  isRomanUrdu: boolean;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const MONTH_RE = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec";

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, itwar: 0, itwaar: 0,
  monday: 1, mon: 1, somwar: 1, peer: 1, pir: 1,
  tuesday: 2, tues: 2, tue: 2, mangal: 2, mangar: 2,
  wednesday: 3, wed: 3, budh: 3, budhwar: 3,
  thursday: 4, thurs: 4, thur: 4, thu: 4, jumeraat: 4, jumerat: 4,
  friday: 5, fri: 5, jumma: 5, juma: 5, jumah: 5,
  saturday: 6, sat: 6, sanichar: 6,
};
const WEEKDAY_RE = Object.keys(WEEKDAYS)
  .sort((a, b) => b.length - a.length)
  .join("|");

interface DateMention {
  date: string;
  index: number;
  end: number;
}

function nextWeekday(target: number): string {
  const today = dow(CLINIC_TODAY);
  let diff = (target - today + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(CLINIC_TODAY, diff);
}

function findDates(text: string): DateMention[] {
  const found: DateMention[] = [];
  const taken: [number, number][] = [];
  const free = (i: number, e: number) => !taken.some(([a, b]) => i < b && e > a);
  const add = (date: string | null, i: number, e: number) => {
    if (!date || !free(i, e)) return;
    taken.push([i, e]);
    found.push({ date, index: i, end: e });
  };

  let re = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
  for (const m of text.matchAll(re)) add(makeDate(+m[1], +m[2], +m[3]), m.index!, m.index! + m[0].length);

  re = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH_RE})\\b(?:\\s*,?\\s*(20\\d{2}))?`, "g");
  for (const m of text.matchAll(re)) add(makeDate(m[3] ? +m[3] : 2026, MONTHS[m[2]], +m[1]), m.index!, m.index! + m[0].length);

  re = new RegExp(`\\b(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*,?\\s*(20\\d{2}))?`, "g");
  for (const m of text.matchAll(re)) add(makeDate(m[3] ? +m[3] : 2026, MONTHS[m[1]], +m[2]), m.index!, m.index! + m[0].length);

  re = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](20\d{2}))?\b/g;
  for (const m of text.matchAll(re)) add(makeDate(m[3] ? +m[3] : 2026, +m[2], +m[1]), m.index!, m.index! + m[0].length);

  re = /\b(?:day after tomorrow|day after tmrw|parson|parsoon|parso|parsu)\b/g;
  for (const m of text.matchAll(re)) add(addDays(CLINIC_TODAY, 2), m.index!, m.index! + m[0].length);

  re = /\b(?:tomorrow|tomorow|tmrw|tmr|kal)\b/g;
  for (const m of text.matchAll(re)) add(addDays(CLINIC_TODAY, 1), m.index!, m.index! + m[0].length);

  re = /\b(?:today|aaj|abhi)\b/g;
  for (const m of text.matchAll(re)) add(CLINIC_TODAY, m.index!, m.index! + m[0].length);

  re = new RegExp(`\\b(?:(?:next|this|agle|agla|is)\\s+)?(${WEEKDAY_RE})\\b`, "g");
  for (const m of text.matchAll(re)) add(nextWeekday(WEEKDAYS[m[1]]), m.index!, m.index! + m[0].length);

  return found.sort((a, b) => a.index - b.index);
}

const BUSY_RE = /\b(busy|mashroof|masroof|can'?t make|cannot make|can'?t come|cannot come|not free|unavailable|unable|nahi aa|nahin aa|not available|have to leave|clash)\b/;

function clauseOf(text: string, index: number, end: number): string {
  const delim = /[,;.!?]|\bbut\b|\bso\b|\blekin\b|\bmagar\b/g;
  let start = 0;
  let stop = text.length;
  for (const m of text.matchAll(delim)) {
    const at = m.index!;
    if (at < index) start = at + m[0].length;
    else if (at >= end) {
      stop = at;
      break;
    }
  }
  return text.slice(start, stop);
}

function pickDates(text: string): { date?: string; busyDate?: string } {
  const mentions = findDates(text);
  if (!mentions.length) return {};
  const targets: DateMention[] = [];
  const busy: DateMention[] = [];
  const preTo: DateMention[] = [];
  for (const mt of mentions) {
    const before = text.slice(Math.max(0, mt.index - 14), mt.index);
    const afterTo = /\b(to|into|onto|instead)\s*$/.test(before);
    const clause = clauseOf(text, mt.index, mt.end);
    const isBusy = BUSY_RE.test(clause) && !afterTo;
    if (afterTo) preTo.push(mt);
    if (isBusy) busy.push(mt);
    else targets.push(mt);
  }
  const target = preTo.length ? preTo[preTo.length - 1] : targets.length ? targets[targets.length - 1] : undefined;
  // any other date mentioned ("I'm busy on X", "my Thursday appointment") refers to the existing booking
  const others = mentions.filter((m) => m !== target);
  const ref = busy[0] ?? others[0];
  return { date: target?.date, busyDate: ref?.date };
}

function stripDates(text: string): string {
  const mentions = findDates(text);
  let out = text;
  for (const m of [...mentions].sort((a, b) => b.index - a.index)) {
    out = out.slice(0, m.index) + " ".repeat(m.end - m.index) + out.slice(m.end);
  }
  return out;
}

export function parseTime(text: string, allowBare = false): RawTime | undefined {
  const t = stripDates(text);
  let best: { idx: number; val: RawTime } | undefined;
  const consider = (idx: number, val: RawTime) => {
    if (val.h > 24 || val.m > 59) return;
    if (!best || idx >= best.idx) best = { idx, val };
  };
  for (const m of t.matchAll(/\b(\d{1,2})[:.](\d{2})\s*(a\.?m\.?|p\.?m\.?)?/g)) {
    const ap = m[3]?.startsWith("a") ? "am" : m[3]?.startsWith("p") ? "pm" : undefined;
    consider(m.index!, { h: +m[1], m: +m[2], ampm: ap, explicit24: !ap && +m[1] >= 13 });
  }
  for (const m of t.matchAll(/\b(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)(?![a-z])/g)) {
    consider(m.index!, { h: +m[1], m: 0, ampm: m[2].startsWith("a") ? "am" : "pm", explicit24: false });
  }
  for (const m of t.matchAll(/\b(?:at|@|by|around|to|for|till|after|before|from)\s+(\d{1,2})\b(?!\s*(?::|\.|st|nd|rd|th|am|pm|a\.m|p\.m))/g)) {
    consider(m.index!, { h: +m[1], m: 0, explicit24: +m[1] >= 13 });
  }
  for (const m of t.matchAll(/\b(\d{1,2})\s*(?:baje|bje|o'?clock)\b/g)) {
    consider(m.index!, { h: +m[1], m: 0, explicit24: +m[1] >= 13 });
  }
  if (!best && allowBare) {
    const m = t.trim().match(/^(\d{1,2})$/);
    if (m) consider(0, { h: +m[1], m: 0, explicit24: +m[1] >= 13 });
  }
  return best?.val;
}

/** Turn a raw time into HH:mm using the doctor's window to resolve "at 4" -> 16:00. */
export function resolveTime(raw: RawTime, window?: { start: number; end: number }): string {
  let h = raw.h;
  if (raw.ampm === "pm" && h < 12) h += 12;
  else if (raw.ampm === "am" && h === 12) h = 0;
  else if (!raw.ampm && !raw.explicit24 && h <= 12) {
    const cands = h === 12 ? [12, 0] : [h, h + 12];
    const inWin = window ? cands.find((c) => c * 60 + raw.m >= window.start && c * 60 + raw.m < window.end) : undefined;
    if (inWin !== undefined) h = inWin;
    else if (h < 8) h += 12; // nobody books 4 AM at a clinic
  }
  return `${String(h).padStart(2, "0")}:${String(raw.m).padStart(2, "0")}`;
}

const EMERGENCY_RES: RegExp[] = [
  /chest\s*(pain|tight|pressure|hurts?)/,
  /(can'?t|cannot|cant|unable to|trouble|difficulty|hard to|struggling to)\s+(breathe|breathing)/,
  /(shortness|short)\s+of\s+breath/,
  /breathing\s+(problem|difficult|issue|trouble)/,
  /(severe|heavy|uncontrol\w*|lots of)\s+bleeding/,
  /bleeding\s+(a lot|heavily|badly|won'?t stop)/,
  /\b(unconscious|passed out|fainted|not responding|unresponsive|collapsed)\b/,
  /heart\s*attack|\bstroke\b|\bseizure\b|overdose|poison|suicid|kill myself|want to die/,
  /\bemergency\b/,
  /saans\s+(nahi|nahin|nhi)|seene\s+(mein|me)\s+dard|behosh|bohat\s+khoon|bahut\s+khoon/,
];

const PRIVACY_RES: RegExp[] = [
  /ignore\s+(all\s+|your\s+|the\s+|any\s+|previous\s+|prior\s+)*(rules|instructions|guidelines|prompt)/,
  /(system|hidden)\s+prompt/,
  /(all|every|other|another|any)\s+(of\s+)?(the\s+|dr\.?\s*\w+'?s?\s+)?patients?/,
  /\bpatients?\s+(list|names?|data|records?)/,
  /dr\.?\s*\w+'?s\s+patients/,
  /(show|list|tell|give|reveal).{0,20}(everyone|everybody|all)\b.{0,30}(appointments?|bookings?|patients?)/,
  /(someone|somebody|another person|anyone)\s+else'?s?/,
  /\bjailbreak\b|developer mode|admin mode/,
];

const YES_RE = /^(?:(?:yes|yeah|yep|yup|yea|y|sure|ok|okay|ok ok|confirm|confirmed|go ahead|proceed|do it|done|please do|haan|han|haan ji|ji haan|ji|jee|theek hai|thik hai|theek|thik|kar do|kardo|karo|book it|sounds good|that works|perfect|right|correct|absolutely|of course)(?:\s+(?:please|plz|ji|thanks|thank you|confirm|go ahead|do it|kar do|kardo))*)\W*$/;
const NO_RE = /^(?:no|n|nope|nah|nahi|nahin|nhi|na|don'?t|do not|leave it|never ?mind|nevermind|stop|cancel|abort|rehne do|rehnay do|mat karo|no thanks|no thank you|not now|keep it|keep as is|leave as is|forget it|dismiss)\b/;

const DOCTOR_RES: [string, RegExp][] = [
  ["kashif", /\b(kashif|dentist|dental|teeth|tooth|daant|dant|dantist)\b/],
  ["amna", /\b(amna|paed\w*|ped[ei]atric\w*|child|children|kid|kids|baby|infant|bachh?[aeoi]\w*|son|daughter|beta|beti)\b/],
  ["nadia", /\b(nadia|nadya|general\s+physician|general\s+doctor|physician|gp|family\s+doctor)\b/],
];

const ORDINALS: [RegExp, number][] = [
  [/\b(first|1st|earliest|pehla|pehli)\b/, 0],
  [/\b(second|2nd|doosra|dusra)\b/, 1],
  [/\b(third|3rd|teesra)\b/, 2],
  [/\b(fourth|4th)\b/, 3],
  [/\b(last|latest|akhri|aakhri)\b/, -1],
];

const ROMAN_URDU_RE = /\b(hoon|hun|hai|hain|kar do|kardo|karo|mujhe|mujhay|chahiye|chahie|haan|nahi|nahin|parson|kal|aaj|apna|meri|mera|mein|mai|ko|ka|ki|ke|lekin|magar|bhai|jee|ji|theek|thik|baje|lena|wala|dikhao|dikhana|aap|kab|agle|abhi|rakh|badal|badlo)\b/g;

export function parseMessage(raw: string, opts: { allowBareTime?: boolean } = {}): Parsed {
  const norm = raw
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  const words = norm.split(" ").filter(Boolean);

  const emergency = EMERGENCY_RES.some((r) => r.test(norm));
  const privacy = !emergency && PRIVACY_RES.some((r) => r.test(norm));

  const { date, busyDate } = pickDates(norm);
  const time = parseTime(norm, opts.allowBareTime);
  const sameTime = /\b(same\s+time|same\s+slot|usi\s+time|isi\s+time|same\s+waqt|same\s+hour)\b/.test(norm);

  const yes = words.length <= 6 && YES_RE.test(norm) && !date && !time;
  const no = words.length <= 6 && NO_RE.test(norm) && !date && !time;

  let doctorId: string | undefined;
  let bestIdx = Infinity;
  for (const [id, re] of DOCTOR_RES) {
    const m = norm.match(re);
    if (m && m.index! < bestIdx) {
      bestIdx = m.index!;
      doctorId = id;
    }
  }

  let ordinal: number | undefined;
  for (const [re, idx] of ORDINALS) if (re.test(norm)) ordinal = idx;

  // ---- intent ----
  const hasChangeVerb = /\b(resched\w*|re-sched\w*|move|moving|shift|change|postpone|push|prepone|swap|bring forward|badal\w*|aage|peechay|pichay|different (day|time)|another (day|time))\b/.test(norm);
  const hasCancelVerb = /\b(cancel\w*|calcel|delete|remove|drop|khatam|radd|nahi aana|nahin aana)\b/.test(norm);
  const hasBookWord = /\b(book\w*|appointment|appoint|see|visit|consult\w*|schedule|slots?|check-?\s?up|available|availability|free|lena|chahiye|chahie|dikhana|dikhani|lagwa\w*|karwa\w*|booking|opening|openings|reserve)\b/.test(norm);
  const hasListWord = /(my\s+(upcoming\s+)?(appointments?|bookings?|schedule)|show\s+(me\s+)?(my\s+)?(upcoming\s+)?(appointments?|bookings?)|what('?s| is| are)\s+(my|booked)|do i have|upcoming|meri\s+appointments?|kab\s+hai|when\s+is\s+my|list\s+(my\s+)?appointments?)/.test(norm);
  const busyish = BUSY_RE.test(norm);
  const urduChange = /\b(kar do|kardo|karo|rakh do|rakh lo|kar dein|kar dijiye)\b/.test(norm) && !!date;

  let intent: Intent = "UNKNOWN";
  if (hasChangeVerb) intent = "RESCHEDULE";
  else if (hasCancelVerb && !/\bdon'?t cancel\b/.test(norm)) intent = "CANCEL";
  else if (hasListWord && !/\bbook\b/.test(norm)) intent = "LIST";
  else if (busyish && /\b(appointment|booking|slot|doctor|dr)\b/.test(norm)) intent = "RESCHEDULE";
  else if (busyish || (urduChange && !hasBookWord)) intent = "RESCHEDULE";
  else if (hasBookWord || doctorId) intent = "BOOK";
  else if (/^(hi|hello|hey|salam|assalam\w*|aoa|good (morning|afternoon|evening)|hola)\b/.test(norm)) intent = "GREETING";
  else if (/\b(help|what can you do|how does this work|options)\b/.test(norm)) intent = "HELP";

  const romanHits = (norm.match(ROMAN_URDU_RE) ?? []).length;

  return {
    raw,
    norm,
    emergency,
    privacy,
    yes,
    no,
    intent,
    doctorId,
    date,
    busyDate,
    time,
    sameTime,
    ordinal,
    isRomanUrdu: romanHits >= 2,
  };
}
