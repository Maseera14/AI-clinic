import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import { doctorById } from "../data/seed";
import {
  confirmProposal,
  declineProposal,
  errorMessage,
  pushTurn,
  runAssistant,
  userMessage,
  welcomeMessage,
  type TurnResult,
} from "../lib/assistant";
import { fmtShort, fmtStartLong, fmtTimeStamp, splitStart } from "../lib/dates";
import { appendMessages, clearChat, getChat, useDb } from "../lib/store";
import type { ChatMessage, Proposal, SlotOption } from "../types";
import { DoctorDot } from "./ui";

export function ChatPanel({ patientId }: { patientId: string }) {
  const db = useDb();
  const chat = db.chats[patientId];
  const messages = chat?.messages ?? [];
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // greet once per fresh conversation
  useEffect(() => {
    if (getChat(patientId).messages.length === 0) {
      appendMessages(patientId, [welcomeMessage(patientId)], {});
    }
  }, [patientId, messages.length]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, busy]);

  async function exec(task: (progress: (t: string) => void) => Promise<TurnResult> | TurnResult) {
    setBusy("Working on it…");
    try {
      const result = await task(setBusy);
      pushTurn(patientId, result);
    } catch (err) {
      appendMessages(patientId, [errorMessage(err)]);
    } finally {
      setBusy(null);
    }
  }

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    if (t === "Try again") return retry();
    appendMessages(patientId, [userMessage(t)]);
    setInput("");
    void exec((p) => runAssistant(patientId, t, p));
  }

  function retry() {
    if (busy) return;
    const last = [...getChat(patientId).messages].reverse().find((m) => m.role === "user");
    if (!last) return;
    void exec((p) => runAssistant(patientId, last.text, p));
  }

  function onConfirm(p: Proposal) {
    if (busy) return;
    appendMessages(patientId, [userMessage("Confirm")]);
    void exec((progress) => confirmProposal(patientId, p.id, progress));
  }

  function onDecline(p: Proposal) {
    if (busy) return;
    appendMessages(patientId, [userMessage("Cancel")]);
    void exec(() => declineProposal(patientId, p.id));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    send(input);
  }

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "assistant") return i;
    return -1;
  })();

  return (
    <section className="chat card">
      <div className="chat-head">
        <div className="chat-title">
          <div className="bot-avatar">
            <Bot size={20} />
          </div>
          <div>
            <h2>Booking assistant</h2>
            <span className="online">
              <i /> Checks the real schedule · asks before changing anything
            </span>
          </div>
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => clearChat(patientId)}
          disabled={!!busy}
          title="Start a new conversation"
        >
          <RotateCcw size={14} /> New chat
        </button>
      </div>

      <div className="chat-body" role="log" aria-live="polite">
        {messages.map((m, i) => (
          <Bubble
            key={m.id}
            m={m}
            interactive={i === lastAssistantIdx && !busy}
            busy={!!busy}
            onSend={send}
            onConfirm={onConfirm}
            onDecline={onDecline}
          />
        ))}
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
  interactive,
  busy,
  onSend,
  onConfirm,
  onDecline,
}: {
  m: ChatMessage;
  interactive: boolean;
  busy: boolean;
  onSend: (t: string) => void;
  onConfirm: (p: Proposal) => void;
  onDecline: (p: Proposal) => void;
}) {
  const tone = m.tone ?? "default";
  const Icon =
    tone === "emergency" ? ShieldAlert : tone === "error" ? XCircle : tone === "warning" ? AlertTriangle : tone === "success" ? CheckCircle2 : null;

  return (
    <div className={`msg ${m.role}`}>
      <div className={`bubble tone-${tone}`}>
        {Icon && <Icon size={18} className="bubble-icon" />}
        <div className="bubble-text">{m.text}</div>

        {m.proposal && (
          <ProposalCard p={m.proposal} disabled={busy} onConfirm={() => onConfirm(m.proposal!)} onDecline={() => onDecline(m.proposal!)} />
        )}

        {m.options && m.options.length > 0 && (
          <div className="slot-grid">
            {m.options.map((o) => (
              <SlotButton key={o.start} o={o} disabled={!interactive} onPick={onSend} />
            ))}
          </div>
        )}

        {m.chips && m.chips.length > 0 && interactive && (
          <div className="chips">
            {m.chips.map((c) => (
              <button key={c} className="chip" onClick={() => onSend(c)} disabled={busy}>
                {c}
              </button>
            ))}
          </div>
        )}
        <div className="bubble-time">{fmtTimeStamp(new Date(m.ts).toISOString())}</div>
      </div>
    </div>
  );
}

function SlotButton({ o, disabled, onPick }: { o: SlotOption; disabled: boolean; onPick: (t: string) => void }) {
  const { date, time } = splitStart(o.start);
  return (
    <button className="slot-btn" disabled={disabled} onClick={() => onPick(`${fmtShort(date)} at ${time}`)}>
      <span>{fmtShort(date)}</span>
      <strong>{time}</strong>
    </button>
  );
}

const typeTitle = { BOOK: "New appointment", RESCHEDULE: "Reschedule appointment", CANCEL: "Cancel appointment" } as const;

function ProposalCard({
  p,
  disabled,
  onConfirm,
  onDecline,
}: {
  p: Proposal;
  disabled: boolean;
  onConfirm: () => void;
  onDecline: () => void;
}) {
  const doc = doctorById(p.doctorId);
  const statusText: Record<Proposal["status"], string> = {
    pending: "",
    confirmed: "Confirmed",
    declined: "Declined — nothing changed",
    superseded: "Replaced by a newer request",
    failed: "Could not be saved",
  };
  return (
    <div className={`proposal status-${p.status} type-${p.type.toLowerCase()}`}>
      <div className="proposal-title">{typeTitle[p.type]}</div>
      <div className="proposal-doc">
        <DoctorDot doctorId={doc.id} /> {doc.name} <span className="muted">· {doc.speciality}</span>
      </div>
      <div className="proposal-change">
        {p.oldStart && (
          <div className={`pc-old ${p.type === "RESCHEDULE" || p.type === "CANCEL" ? "struck" : ""}`}>
            <span className="pc-label">{p.type === "CANCEL" ? "Appointment" : "Current"}</span>
            {fmtStartLong(p.oldStart)}
          </div>
        )}
        {p.oldStart && p.newStart && <ArrowRight size={16} className="pc-arrow" />}
        {p.newStart && (
          <div className="pc-new">
            <span className="pc-label">{p.type === "BOOK" ? "Slot" : "New"}</span>
            {fmtStartLong(p.newStart)}
          </div>
        )}
      </div>
      {p.status === "pending" ? (
        <div className="proposal-actions">
          <button className="btn btn-primary" onClick={onConfirm} disabled={disabled}>
            <Check size={16} /> Confirm
          </button>
          <button className="btn btn-outline" onClick={onDecline} disabled={disabled}>
            <X size={16} /> Cancel
          </button>
        </div>
      ) : (
        <div className={`proposal-status s-${p.status}`}>{statusText[p.status]}</div>
      )}
    </div>
  );
}
