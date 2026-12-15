import { ChevronLeft, ChevronRight } from "lucide-react";
import { DOCTORS, doctorById, userById } from "../data/seed";
import { CLINIC_TODAY } from "../config";
import { addDays, fmtLong, isWeekend } from "../lib/dates";
import { doctorWorksOn, slotTimes } from "../lib/schedule";
import type { Appointment } from "../types";

export function DaySchedule({
  date,
  onDateChange,
  appointments,
  doctorIds,
  showPatients = true,
}: {
  date: string;
  onDateChange: (d: string) => void;
  appointments: Appointment[];
  doctorIds?: string[];
  showPatients?: boolean;
}) {
  const docs = DOCTORS.filter((d) => !doctorIds || doctorIds.includes(d.id));
  return (
    <div className="day-schedule">
      <div className="day-nav">
        <button className="btn btn-outline btn-sm" onClick={() => onDateChange(addDays(date, -1))} aria-label="Previous day">
          <ChevronLeft size={16} />
        </button>
        <div className="day-title">
          {fmtLong(date)}
          {date === CLINIC_TODAY && <span className="today-pill">Today</span>}
        </div>
        <button className="btn btn-outline btn-sm" onClick={() => onDateChange(addDays(date, 1))} aria-label="Next day">
          <ChevronRight size={16} />
        </button>
        {date !== CLINIC_TODAY && (
          <button className="link-btn" onClick={() => onDateChange(CLINIC_TODAY)}>
            Back to today
          </button>
        )}
      </div>

      {isWeekend(date) && <div className="alert alert-info">The clinic is closed on weekends.</div>}

      <div className="day-columns" style={{ gridTemplateColumns: `repeat(${docs.length}, minmax(0, 1fr))` }}>
        {docs.map((d) => {
          const works = doctorWorksOn(d.id, date) && !isWeekend(date);
          return (
            <div key={d.id} className="day-col">
              <div className="day-col-head" style={{ borderTopColor: d.color }}>
                <strong>{d.name}</strong>
                <span>{d.speciality}</span>
              </div>
              {!works ? (
                <div className="slot-row off">Not working this day</div>
              ) : (
                slotTimes(d.id).map((t) => {
                  const a = appointments.find(
                    (x) => x.status === "BOOKED" && x.doctorId === d.id && x.start === `${date}T${t}`,
                  );
                  return (
                    <div key={t} className={`slot-row ${a ? "booked" : "free"}`} style={a ? { borderLeftColor: doctorById(a.doctorId).color } : undefined}>
                      <span className="slot-time">{t}</span>
                      <span className="slot-label">{a ? (showPatients ? userById(a.patientId)?.name : "Booked") : "Free"}</span>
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
