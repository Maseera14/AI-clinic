import { useState } from "react";
import { CalendarCheck, CalendarX } from "lucide-react";
import { CLINIC_TODAY } from "../config";
import { doctorById, userById } from "../data/seed";
import { fmtLong, splitStart } from "../lib/dates";
import { workingDaysLabel } from "../lib/schedule";
import { useDb } from "../lib/store";
import type { User } from "../types";
import { DaySchedule } from "./DaySchedule";
import { Card, Empty } from "./ui";

export function DoctorView({ user }: { user: User }) {
  const db = useDb();
  const [date, setDate] = useState(CLINIC_TODAY);
  const doc = doctorById(user.doctorId!);
  const upcoming = db.appointments
    .filter((a) => a.doctorId === doc.id && a.status === "BOOKED")
    .sort((a, b) => (a.start < b.start ? -1 : 1));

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
      </div>
    </div>
  );
}
