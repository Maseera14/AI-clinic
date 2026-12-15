import { useEffect, useState } from "react";
import { CalendarClock, CalendarX2, CheckCircle2, History, Plus, Repeat, Trash2 } from "lucide-react";
import { doctorById } from "../data/seed";
import { fmtLong, fmtStartShort, splitStart } from "../lib/dates";
import { useDb } from "../lib/store";
import type { Appointment } from "../types";
import { BookingModal, CancelModal } from "./AppointmentModals";
import { Card, DoctorDot, Empty, StatusBadge } from "./ui";

type Modal = { type: "book" } | { type: "reschedule"; appt: Appointment } | { type: "cancel"; appt: Appointment } | null;

export function MyAppointments({ patientId }: { patientId: string }) {
  const db = useDb();
  const [showCancelled, setShowCancelled] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const mine = db.appointments.filter((a) => a.patientId === patientId);
  const booked = mine.filter((a) => a.status === "BOOKED").sort((a, b) => (a.start < b.start ? -1 : 1));
  const cancelled = mine.filter((a) => a.status === "CANCELLED");

  function lastChange(id: number) {
    const entries = db.changelog.filter((c) => c.appointmentId === id);
    return entries[entries.length - 1];
  }

  function done(message: string) {
    setModal(null);
    setNotice(message);
  }

  return (
    <Card
      title="My appointments"
      icon={<CalendarClock size={18} />}
      actions={
        <div className="card-actions">
          <span className="count-pill">{booked.length}</span>
          <button className="btn btn-primary btn-sm" onClick={() => setModal({ type: "book" })}>
            <Plus size={15} /> Book
          </button>
        </div>
      }
      className="appts-card"
    >
      {notice && (
        <div className="alert alert-success inline" role="status">
          <CheckCircle2 size={16} /> {notice}
        </div>
      )}

      {booked.length === 0 ? (
        <Empty icon={<CalendarX2 size={28} />}>
          No upcoming appointments. Tap “Book”, or ask the assistant, e.g. “Book Dr. Nadia tomorrow at 11”.
        </Empty>
      ) : (
        <ul className="appt-list">
          {booked.map((a) => {
            const d = doctorById(a.doctorId);
            const { date, time } = splitStart(a.start);
            const last = lastChange(a.id);
            return (
              // key includes the start so the card re-animates whenever it is moved
              <li key={`${a.id}-${a.start}`} className="appt-item flash" style={{ borderLeftColor: d.color }}>
                <div className="appt-time">
                  <strong>{time}</strong>
                  <span>{fmtLong(date)}</span>
                </div>
                <div className="appt-info">
                  <div className="appt-doc">
                    <DoctorDot doctorId={d.id} />
                    {d.name}
                  </div>
                  <div className="muted">
                    {d.speciality} · {a.reason}
                  </div>
                  {last?.action === "RESCHEDULED" && last.oldStart && (
                    <div className="appt-note">
                      <History size={13} /> Moved from {fmtStartShort(last.oldStart)}
                    </div>
                  )}
                </div>
                <div className="appt-side">
                  <StatusBadge status={a.status} />
                  <div className="appt-buttons">
                    <button className="mini-btn" onClick={() => setModal({ type: "reschedule", appt: a })} aria-label={`Reschedule appointment with ${d.name}`}>
                      <Repeat size={13} /> Move
                    </button>
                    <button className="mini-btn danger" onClick={() => setModal({ type: "cancel", appt: a })} aria-label={`Cancel appointment with ${d.name}`}>
                      <Trash2 size={13} /> Cancel
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {cancelled.length > 0 && (
        <div className="cancelled-block">
          <button className="link-btn" onClick={() => setShowCancelled((v) => !v)}>
            {showCancelled ? "Hide" : "Show"} cancelled ({cancelled.length})
          </button>
          {showCancelled && (
            <ul className="appt-list muted-list">
              {cancelled.map((a) => (
                <li key={a.id} className="appt-item cancelled">
                  <div className="appt-info">
                    <div className="appt-doc">{doctorById(a.doctorId).name}</div>
                    <div className="muted">{fmtStartShort(a.start)}</div>
                  </div>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {modal?.type === "book" && <BookingModal actorId={patientId} patientId={patientId} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === "reschedule" && (
        <BookingModal actorId={patientId} patientId={patientId} appointment={modal.appt} onClose={() => setModal(null)} onDone={done} />
      )}
      {modal?.type === "cancel" && <CancelModal actorId={patientId} appointment={modal.appt} onClose={() => setModal(null)} onDone={done} />}
    </Card>
  );
}
