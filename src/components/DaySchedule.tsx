import { ChevronLeft, ChevronRight } from "lucide-react";
import { useClinic } from "../lib/clinic";
import { addDays, dow, fmtLong, localStart, minutesToTime, timeToMinutes } from "../lib/dates";
import type { Appointment, ClinicDoctor } from "../types";

/** Half-hour slots for one doctor on one date, built from the working hours the API provides. */
function slotsFor(d: ClinicDoctor, date: string, slotMinutes: number): string[] {
  const s = d.schedule.find((x) => x.dayOfWeek === dow(date));
  if (!s) return [];
  const out: string[] = [];
  for (let m = timeToMinutes(s.start); m + slotMinutes <= timeToMinutes(s.end); m += slotMinutes) out.push(minutesToTime(m));
  return out;
}

export function DaySchedule({
  date,
  onDateChange,
  appointments,
  doctorIds,
}: {
  date: string;
  onDateChange: (d: string) => void;
  appointments: Appointment[];
  doctorIds?: string[];
}) {
  const { clinic, colorOf } = useClinic();
  const docs = clinic.doctors.filter((d) => !doctorIds || doctorIds.includes(d.id));
  const closed = clinic.doctors.every((d) => !d.schedule.some((x) => x.dayOfWeek === dow(date)));
  return (
    <div className="day-schedule">
      <div className="day-nav">
        <button className="btn btn-outline btn-sm" onClick={() => onDateChange(addDays(date, -1))} aria-label="Previous day">
          <ChevronLeft size={16} />
        </button>
        <div className="day-title">
          {fmtLong(date)}
          {date === clinic.clinicDate && <span className="today-pill">Today</span>}
        </div>
        <button className="btn btn-outline btn-sm" onClick={() => onDateChange(addDays(date, 1))} aria-label="Next day">
          <ChevronRight size={16} />
        </button>
        {date !== clinic.clinicDate && (
          <button className="link-btn" onClick={() => onDateChange(clinic.clinicDate)}>
            Back to today
          </button>
        )}
      </div>

      {closed && <div className="alert alert-info">The clinic is closed on this day.</div>}

      <div className="day-columns" style={{ gridTemplateColumns: `repeat(${docs.length}, minmax(0, 1fr))` }}>
        {docs.map((d) => {
          const slots = slotsFor(d, date, clinic.slotMinutes);
          return (
            <div key={d.id} className="day-col">
              <div className="day-col-head" style={{ borderTopColor: colorOf(d.id) }}>
                <strong>{d.name}</strong>
                <span>{d.speciality}</span>
              </div>
              {slots.length === 0 ? (
                <div className="slot-row off">Not working this day</div>
              ) : (
                slots.map((t) => {
                  const a = appointments.find((x) => x.status === "BOOKED" && x.doctorId === d.id && localStart(x.startAt) === `${date}T${t}`);
                  return (
                    <div key={t} className={`slot-row ${a ? "booked" : "free"}`} style={a ? { borderLeftColor: colorOf(d.id) } : undefined}>
                      <span className="slot-time">{t}</span>
                      <span className="slot-label">{a ? a.patientLabel : "Free"}</span>
                    </div>
                  );
                })
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}