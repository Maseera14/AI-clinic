import { useState } from "react";
import { CalendarClock, CalendarX2, History } from "lucide-react";
import { doctorById } from "../data/seed";
import { fmtLong, fmtStartShort, splitStart } from "../lib/dates";
import { useDb } from "../lib/store";
import { Card, DoctorDot, Empty, StatusBadge } from "./ui";

export function MyAppointments({ patientId }: { patientId: string }) {
  const db = useDb();
  const [showCancelled, setShowCancelled] = useState(false);

  const mine = db.appointments.filter((a) => a.patientId === patientId);
  const booked = mine.filter((a) => a.status === "BOOKED").sort((a, b) => (a.start < b.start ? -1 : 1));
  const cancelled = mine.filter((a) => a.status === "CANCELLED");

  function lastChange(id: number) {
    const entries = db.changelog.filter((c) => c.appointmentId === id);
    return entries[entries.length - 1];
  }

  return (
    <Card
      title="My appointments"
      icon={<CalendarClock size={18} />}
      actions={<span className="count-pill">{booked.length}</span>}
      className="appts-card"
    >
      {booked.length === 0 ? (
        <Empty icon={<CalendarX2 size={28} />}>
          No upcoming appointments. Ask the assistant to book one, e.g. “Book Dr. Nadia tomorrow at 11”.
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
                <StatusBadge status={a.status} />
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
    </Card>
  );
}
