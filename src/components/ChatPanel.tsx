import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Loader2, MessageSquareText, Send, ShieldAlert, X, XCircle } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useClinic } from "../lib/clinic";
import { fmtTimeStamp } from "../lib/dates";
import { useFeed } from "../lib/feed";
import type { Appointment, Offer, Pending, ServerChatMessage, User } from "../types";
import { DoctorDot } from "./ui";

type Tone = "default" | "error" | "warning" | "success" | "emergency";
interface Msg extends ServerChatMessage {
  tone?: Tone;
  /** shows a "Try again" button that re-sends this text */
  retry?: string;
  local?: boolean;
}

/** An instruction from the "My appointments" panel: either send it straight away or pre-fill the box. */
export interface ChatRequest {
  id: number;
  text: string;
  send: boolean;
}

let localId = 0;
const nextId = (p: string) => `${p}${Date.now().toString(36)}${(localId++).toString(36)}`;

function toneOf(text: string, extra?: Tone): Tone {
  if (extra) return extra;
  if (/\b1122\b/.test(text)) return "emergency";
  if (/(not available|does not work|is closed|already booked|have not booked|could not|can't|cannot|no longer)/i.test(text)) return "warning";
  return "default";
}

export function ChatPanel({ user, request }: { user: User; request: ChatRequest | null }) {
  const { clinic } = useClinic();
  const { appointments, setAppointments, refresh } = useFeed();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const handled = useRef(0);

  // the conversation lives on the server, so it survives refreshes and works on any device
  const loadChat = useCallback(async () => {
    try {
      const s = await api.chat();
      if (busyRef.current) return; // a message is in flight; its result brings the latest state
      setMessages(s.messages);
      setPending(s.pending);
      setOffers(s.offers ?? []);
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load the conversation.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, busy, pending, offers.length]);

  const push = (m: Msg) => setMessages((cur) => [...cur, m]);

  const applyResult = useCallback(
    (tempUserId: string | null, r: Awaited<ReturnType<typeof api.confirm>>, successTone = false) => {
      setMessages((cur) => {
        const incoming = new Set([r.userMessage?.id, r.assistantMessage?.id].filter(Boolean));
        const base = cur.filter((m) => m.id !== tempUserId && !incoming.has(m.id));
        const next: Msg[] = [...base, r.userMessage];
        if (r.assistantMessage) {
          next.push({ ...r.assistantMessage, tone: r.error ? "error" : toneOf(r.assistantMessage.content, successTone && !r.pending ? "success" : undefined) });
        }
        if (r.error) {
          next.push({ id: nextId("e"), role: "assistant", content: r.error, createdAt: new Date().toISOString(), tone: "error", local: true });
        }
        return next;
      });
      setPending(r.pending);
      setOffers(r.offers ?? []);
      if (r.appointments) setAppointments(r.appointments);
      else void refresh();
    },
    [refresh, setAppointments],
  );

  const failure = useCallback((e: unknown, retry?: string) => {
    const detail = e instanceof ApiError || e instanceof Error ? e.message : "";
    push({
      id: nextId("e"),
      role: "assistant",
      content: `The assistant isn't responding right now. Nothing was changed.${detail ? `\n(${detail})` : ""}`,
      createdAt: new Date().toISOString(),
      tone: "error",
      local: true,
      retry,
    });
  }, []);

  const send = useCallback(
    async (text: string) => {
      const t = text.trim();
      if (!t || busyRef.current) return;
      busyRef.current = true;
      setInput("");
      const tempId = nextId("u");
      push({ id: tempId, role: "user", content: t, createdAt: new Date().toISOString(), local: true });
      setOffers([]);
      setBusy("Understanding your request…");
      try {
        const r = await api.sendMessage(t, (s) => setBusy(s));
        applyResult(tempId, r);
      } catch (e) {
        failure(e, t);
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [applyResult, failure],
  );

  const answer = useCallback(
    async (kind: "confirm" | "decline" | "choose", offer?: Offer) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(kind === "confirm" ? "Checking that the slot is still free…" : kind === "choose" ? `Checking ${offer?.fullLabel ?? "that time"}…` : "Leaving everything as it is…");
      try {
        const r =
          kind === "confirm"
            ? await api.confirm(pending?.id)
            : kind === "decline"
              ? await api.decline(pending?.id)
              : await api.choose(offer!.startAt);
        applyResult(null, r, kind === "confirm");
      } catch (e) {
        failure(e);
        void loadChat();
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [applyResult, failure, loadChat, pending],
  );

  // requests coming from the "My appointments" buttons
  useEffect(() => {
    if (!request || request.id === handled.current) return;
    handled.current = request.id;
    if (request.send) void send(request.text);
    else {
      setInput(request.text);
      inputRef.current?.focus();
    }
  }, [request, send]);

  function submit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "assistant") return i;
    return -1;
  })();

  const firstDoctor = clinic.doctors[0]?.name;
  const suggestions = [
    "Move my appointment to Friday, same time",
    firstDoctor ? `Book ${firstDoctor} on Wednesday at 11` : "Book an appointment",
    "Show my appointments",
  ];

  return (
    <section className="chat card">
      <div className="chat-head">
        <div className="chat-title">
          <div className="bot-avatar">
            <MessageSquareText size={20} />
          </div>
          <div>
            <h2>Book by message</h2>
            <span className="online">Live clinic schedule · you confirm every change</span>
          </div>
        </div>
      </div>

      <div className="chat-body" role="log" aria-live="polite">
        {!loaded && (
          <div className="msg assistant">
            <div className="bubble loading">
              <Loader2 size={16} className="spin" />
              <span>Loading your conversation…</span>
            </div>
          </div>
        )}
        {loadError && (
          <div className="alert alert-error" role="alert">
            {loadError}{" "}
            <button className="link-btn" onClick={() => void loadChat()}>
              Try again
            </button>
          </div>
        )}
        {loaded && messages.length === 0 && !loadError && (
          <div className="msg assistant">
            <div className="bubble tone-default">
              <div className="bubble-text">
                {`Hello ${user.name.split(" ")[0]}. Tell us what you need: a new appointment, a different time, or a cancellation. English or Roman Urdu both work, and nothing changes until you confirm.`}
              </div>
              <div className="chips">
                {suggestions.map((s) => (
                  <button key={s} className="chip" onClick={() => void send(s)} disabled={!!busy}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <Bubble
            key={m.id}
            m={m}
            isLast={i === lastAssistantIdx}
            pending={i === lastAssistantIdx ? pending : null}
            offers={i === lastAssistantIdx ? offers : []}
            appointments={appointments}
            busy={!!busy}
            onSend={(t) => void send(t)}
            onChoose={(o) => void answer("choose", o)}
            onConfirm={() => void answer("confirm")}
            onDecline={() => void answer("decline")}
          />
        ))}
        {pending && lastAssistantIdx === -1 && (
          <div className="msg assistant">
            <div className="bubble">
              <ProposalCard p={pending} appointments={appointments} disabled={!!busy} onConfirm={() => void answer("confirm")} onDecline={() => void answer("decline")} />
            </div>
          </div>
        )}
        {busy && (
          <div className="msg assistant">
            <div className="bubble loading">
              <Loader2 size={16} className="spin" />
              <span>{busy}</span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form className="chat-input" onSubmit={submit}>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Try: "Move my appointment to Friday, same time"'
          aria-label="Message to the booking assistant"
          disabled={!!busy}
        />
        <button className="btn btn-primary" type="submit" disabled={!!busy || !input.trim()} aria-label="Send">
          <Send size={16} />
          <span className="hide-sm">Send</span>
        </button>
      </form>
    </section>
  );
}

function Bubble({
  m,
  isLast,
  pending,
  offers,
  appointments,
  busy,
  onSend,
  onChoose,
  onConfirm,
  onDecline,
}: {
  m: Msg;
  isLast: boolean;
  pending: Pending | null;
  offers: Offer[];
  appointments: Appointment[];
  busy: boolean;
  onSend: (t: string) => void;
  onChoose: (o: Offer) => void;
  onConfirm: () => void;
  onDecline: () => void;
}) {
  const tone = m.role === "assistant" ? (m.tone ?? toneOf(m.content)) : "default";
  const Icon =
    tone === "emergency" ? ShieldAlert : tone === "error" ? XCircle : tone === "warning" ? AlertTriangle : tone === "success" ? CheckCircle2 : null;

  return (
    <div className={`msg ${m.role}`}>
      <div className={`bubble tone-${tone}`}>
        {Icon && <Icon size={18} className="bubble-icon" />}
        <div className="bubble-text">{m.content}</div>

        {isLast && pending && <ProposalCard p={pending} appointments={appointments} disabled={busy} onConfirm={onConfirm} onDecline={onDecline} />}

        {isLast && offers.length > 0 && (
          <div className="slot-grid">
            {offers.map((o) => (
              <button key={o.startAt + o.doctorId} className="slot-btn" disabled={busy} title={o.fullLabel} onClick={() => onChoose(o)}>
                <span>{o.shortLabel.replace(/\s\d{1,2}:\d{2}$/, "")}</span>
                <strong>{o.timeLabel}</strong>
              </button>
            ))}
          </div>
        )}

        {m.retry && (
          <div className="chips">
            <button className="chip" onClick={() => onSend(m.retry!)} disabled={busy}>
              Try again
            </button>
          </div>
        )}
        <div className="bubble-time">{fmtTimeStamp(m.createdAt)}</div>
      </div>
    </div>
  );
}

const typeTitle = { BOOK: "New appointment", RESCHEDULE: "Reschedule appointment", CANCEL: "Cancel appointment" } as const;

function ProposalCard({
  p,
  appointments,
  disabled,
  onConfirm,
  onDecline,
}: {
  p: Pending;
  appointments: Appointment[];
  disabled: boolean;
  onConfirm: () => void;
  onDecline: () => void;
}) {
  const current = p.appointmentId ? appointments.find((a) => a.id === p.appointmentId) : undefined;
  const { clinic } = useClinic();
  const doc = clinic.doctors.find((d) => d.id === p.doctorId);
  return (
    <div className={`proposal status-pending type-${p.type.toLowerCase()}`}>
      <div className="proposal-title">{typeTitle[p.type] ?? "Change"}</div>
      <div className="proposal-doc">
        <DoctorDot doctorId={p.doctorId} /> {p.doctorName} {doc && <span className="muted">· {doc.speciality}</span>}
      </div>
      <div className="proposal-change">
        {p.type === "RESCHEDULE" && current && (
          <>
            <div className="pc-old struck">
              <span className="pc-label">Current</span>
              {current.fullLabel}
            </div>
            <ArrowRight size={16} className="pc-arrow" />
          </>
        )}
        {p.type === "CANCEL" ? (
          <div className="pc-old struck">
            <span className="pc-label">Appointment</span>
            {p.fullLabel}
          </div>
        ) : (
          <div className="pc-new">
            <span className="pc-label">{p.type === "BOOK" ? "Slot" : "New"}</span>
            {p.fullLabel}
          </div>
        )}
      </div>
      <div className="proposal-actions">
        <button className="btn btn-primary" onClick={onConfirm} disabled={disabled}>
          <Check size={16} /> Confirm
        </button>
        <button className="btn btn-outline" onClick={onDecline} disabled={disabled}>
          <X size={16} /> Cancel
        </button>
      </div>
    </div>
  );
}
