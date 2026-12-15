import { useState } from "react";
import { Bell, CalendarCheck, CalendarX, History } from "lucide-react";
import { CLINIC_TODAY } from "../config";
import { doctorById, userById } from "../data/seed";
import { fmtLong, splitStart } from "../lib/dates";
import { workingDaysLabel } from "../lib/schedule";
import { useDb } from "../lib/store";
import type { User } from "../types";
import { DaySchedule } from "./DaySchedule";
import { describeChange } from "./ReceptionView";
import { Card, Empty } from "./ui";

export function DoctorView({ user }: { user: User }) {
  const db = useDb();
  const [date, setDate] = useState(CLINIC_TODAY);
  const doc = doctorById(user.doctorId!);
  const upcoming = db.appointments
    .filter((a) => a.doctorId === doc.id && a.status === "BOOKED")
    .sort((a, b) => (a.start < b.start ? -1 : 1));
  const myIds = new Set(db.appointments.filter((a) => a.doctorId === doc.id).map((a) => a.id));
  const recent = db.changelog.filter((c) => myIds.has(c.appointmentId)).reverse().slice(0, 10);

  return (
    <div className="reception">
      <div className="page-head">
        <div>
          <h1>{doc.name}</h1>
          <p className="muted">
            {doc.speciality} · {workingDaysLabel(doc.id)}, {doc.startTime}–{doc.endTime}
          </p>
        </div>
      </div>
      <div className="reception-grid">
        <Card title="Day schedule" icon={<CalendarCheck size={18} />}>
          <DaySchedule date={date} onDateChange={setDate} appointments={db.appointments} doctorIds={[doc.id]} />
        </Card>
        <div className="reception-side">
        <Card title="Upcoming appointments" icon={<CalendarCheck size={18} />}>
          {upcoming.length === 0 ? (
            <Empty icon={<CalendarX size={26} />}>No upcoming appointments.</Empty>
          ) : (
            <ul className="activity">
              {upcoming.map((a) => (
                <li key={a.id}>
                  <span className="act act-booked">{splitStart(a.start).time}</span>
                  <div>
                    <strong>{userById(a.patientId)?.name}</strong>
                    <div className="small">{fmtLong(splitStart(a.start).date)}</div>
                    <div className="muted small">{a.reason}</div>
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
              {recent.map((c) => {
                const a = db.appointments.find((x) => x.id === c.appointmentId);
                return (
                  <li key={c.id}>
                    <span className={`act act-${c.action.toLowerCase()}`}>{c.action.toLowerCase()}</span>
                    <div>
                      <strong>{a ? userById(a.patientId)?.name : "Patient"}</strong>
                      <div className="small">{describeChange(c)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        </div>
      </div>
    </div>
  );
}
