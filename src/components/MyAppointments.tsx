import { useState } from "react";
import { CalendarClock, CalendarX2, History, Loader2, Plus, Repeat, Trash2 } from "lucide-react";
import { useClinic } from "../lib/clinic";
import { fmtIsoShort, fmtLong, isoDate } from "../lib/dates";
import { useFeed } from "../lib/feed";
import { Card, DoctorDot, Empty, StatusBadge } from "./ui";

/**
 * Lists the patient's appointments from the API. Booking, moving and cancelling always go through the
 * assistant, so the server's rules and the confirmation step apply to every change.
 */
export function MyAppointments({ onAsk }: { onAsk: (text: string, send: boolean) => void }) {
  const { appointments, loading, error } = useFeed();
  const { clinic } = useClinic();
  const [showCancelled, setShowCancelled] = useState(false);
  const [picking, setPicking] = useState(false);

  const booked = appointments.filter((a) => a.status === "BOOKED").sort((a, b) => (a.startAt < b.startAt ? -1 : 1));
  const cancelled = appointments.filter((a) => a.status === "CANCELLED");

  return (
    <Card
      title="My appointments"
      icon={<CalendarClock size={18} />}
      actions={
        <div className="card-actions">
          <span className="count-pill">{booked.length}</span>
          <button className="btn btn-primary btn-sm" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
            <Plus size={15} /> Book
          </button>
        </div>
      }
      className="appts-card"
    >
      {picking && (
        <div className="book-picker">
          <span className="muted small">Who would you like to see? The assistant will check the schedule and ask you to confirm.</span>
          <div className="chips">
            {clinic.doctors.map((d) => (
              <button
                key={d.id}
                className="chip"
                onClick={() => {
                  setPicking(false);
                  onAsk(`Book ${d.name} on `, false);
                }}
              >
                <DoctorDot doctorId={d.id} /> {d.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-error inline" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <Empty icon={<Loader2 size={24} className="spin" />}>Loading your appointments…</Empty>
      ) : booked.length === 0 ? (
        <Empty icon={<CalendarX2 size={28} />}>
          No upcoming appointments. Tap “Book”, or ask the assistant, e.g. “Book {clinic.doctors[0]?.name ?? "a doctor"} tomorrow at 11”.
        </Empty>
      ) : (
        <ul className="appt-list">
          {booked.map((a) => {
            const last = a.history[a.history.length - 1];
            return (
              // key includes the start so the card re-animates whenever it is moved
              <li key={`${a.id}-${a.startAt}`} className="appt-item flash" style={{ borderLeftColor: "var(--teal-600)" }}>
                <div className="appt-time">
                  <strong>{a.timeLabel}</strong>
                  <span>{fmtLong(isoDate(a.startAt))}</span>
                </div>
                <div className="appt-info">
                  <div className="appt-doc">
                    <DoctorDot doctorId={a.doctorId} />
                    {a.doctorName}
                  </div>
                  <div className="muted">
                    {a.speciality}
                    {a.reason ? ` · ${a.reason}` : ""}
                    {a.forChild ? " · for your child" : ""}
                  </div>
                  {last?.action === "RESCHEDULED" && last.oldStart && (
                    <div className="appt-note">
                      <History size={13} /> Moved from {fmtIsoShort(last.oldStart)}
                    </div>
                  )}
                </div>
                <div className="appt-side">
                  <StatusBadge status={a.status} />
                  <div className="appt-buttons">
                    <button
                      className="mini-btn"
                      onClick={() => onAsk(`Move my appointment with ${a.doctorName} on ${a.fullLabel} to `, false)}
                      aria-label={`Reschedule appointment with ${a.doctorName}`}
                    >
                      <Repeat size={13} /> Move
                    </button>
                    <button
                      className="mini-btn danger"
                      onClick={() => onAsk(`Cancel my appointment with ${a.doctorName} on ${a.fullLabel}`, true)}
                      aria-label={`Cancel appointment with ${a.doctorName}`}
                    >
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
                    <div className="appt-doc">{a.doctorName}</div>
                    <div className="muted">{a.listLabel}</div>
                  </div>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
