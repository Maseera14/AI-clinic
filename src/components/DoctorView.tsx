import { useState } from "react";
import { Bell, CalendarCheck, CalendarX, Clock, History, Loader2 } from "lucide-react";
import { useClinic } from "../lib/clinic";
import { fmtLong, fmtWhen, isoDate } from "../lib/dates";
import { useFeed } from "../lib/feed";
import type { Appointment, HistoryEntry, User } from "../types";
import { DaySchedule } from "./DaySchedule";
import { describeChange } from "./ReceptionView";
import { Card, Empty } from "./ui";

export function DoctorView({ user }: { user: User }) {
  const { appointments, loading, error } = useFeed();
  const { clinic, doctorByName } = useClinic();
  const [date, setDate] = useState(clinic.clinicDate);
  const doc = doctorByName(user.name);

  const upcoming = appointments.filter((a) => a.status === "BOOKED").sort((a, b) => (a.startAt < b.startAt ? -1 : 1));
  const recent: { a: Appointment; h: HistoryEntry }[] = appointments
    .flatMap((a) => a.history.map((h) => ({ a, h })))
    .sort((x, y) => (x.h.createdAt < y.h.createdAt ? 1 : -1))
    .slice(0, 10);

  return (
    <div className="reception">
      <div className="page-head">
        <div>
          <h1>{user.name}</h1>
          <p className="muted">{doc ? `${doc.speciality} · ${doc.workingDays} · ${doc.hours}` : "Doctor"}</p>
        </div>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      <div className="reception-grid">
        <Card title="Day schedule" icon={<CalendarCheck size={18} />}>
          <DaySchedule date={date} onDateChange={setDate} appointments={appointments} doctorIds={doc ? [doc.id] : undefined} />
        </Card>
        <div className="reception-side">
          <Card title="Upcoming appointments" icon={<CalendarCheck size={18} />}>
            {loading ? (
              <Empty icon={<Loader2 size={24} className="spin" />}>Loading…</Empty>
            ) : upcoming.length === 0 ? (
              <Empty icon={<CalendarX size={26} />}>No upcoming appointments.</Empty>
            ) : (
              <ul className="activity">
                {upcoming.map((a) => (
                  <li key={a.id}>
                    <span className="act act-booked">{a.timeLabel}</span>
                    <div>
                      <strong>{a.patientLabel}</strong>
                      <div className="small">{fmtLong(isoDate(a.startAt))}</div>
                      {a.reason && <div className="muted small">{a.reason}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Recent patient changes" icon={<History size={18} />}>
            {recent.length === 0 ? (
              <Empty icon={<Bell size={26} />}>Nothing yet. When a patient books, moves or cancels, it shows here and in your bell.</Empty>
            ) : (
              <ul className="activity">
                {recent.map(({ a, h }) => (
                  <li key={h.id}>
                    <span className={`act act-${h.action.toLowerCase()}`}>{h.action.toLowerCase()}</span>
                    <div>
                      <strong>{a.patientName}</strong>
                      <div className="small">{describeChange(h)}</div>
                      <div className="muted small">{fmtWhen(h.createdAt)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {doc && (
            <Card title="My working hours" icon={<Clock size={18} />}>
              <ul className="hours-list">
                {doc.schedule.map((s) => (
                  <li key={s.dayOfWeek}>
                    <strong>{s.day}</strong>
                    <span>
                      {s.start}–{s.end}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="fineprint">Last bookable slot starts at {doc.lastSlot}. Hours are managed by the clinic.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
