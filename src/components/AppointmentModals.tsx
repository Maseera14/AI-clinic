import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowRight, CalendarCheck, CalendarClock, CalendarX2, X } from "lucide-react";
import { CLINIC_TODAY } from "../config";
import { DOCTORS, doctorById } from "../data/seed";
import { fmtLong, fmtShort, fmtStartLong, joinStart, splitStart } from "../lib/dates";
import { doctorWorksOn, nextWorkingDates, slotTimes, validateSlot, workingDaysLabel } from "../lib/schedule";
import { bookAppointment, cancelAppointment, rescheduleAppointment, useDb } from "../lib/store";
import type { Appointment } from "../types";
import { DoctorDot } from "./ui";

const defaultReason: Record<string, string> = {
  nadia: "General consultation",
  kashif: "Dental consultation",
  amna: "Child consultation",
};

function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);
}

export function BookingModal({
  patientId,
  appointment,
  onClose,
  onDone,
}: {
  patientId: string;
  /** when set, the patient is moving this appointment instead of booking a new one */
  appointment?: Appointment;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const db = useDb();
  useEscape(onClose);
  const rescheduling = !!appointment;
  const [doctorId, setDoctorId] = useState(appointment?.doctorId ?? "");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const doc = doctorId ? doctorById(doctorId) : undefined;
  const dates = useMemo(() => (doctorId ? nextWorkingDates(doctorId, CLINIC_TODAY, 10) : []), [doctorId]);
  const times = doctorId ? slotTimes(doctorId) : [];

  // is the chosen day usable at all? (weekend / doctor not working / in the past)
  const dayProblem = (() => {
    if (!doctorId || !date) return null;
    const c = validateSlot(db.appointments, doctorId, date, times[0]);
    if (!c.ok && (c.code === "CLOSED_DAY" || c.code === "DOCTOR_OFF")) return c.message;
    if (date < CLINIC_TODAY) return `${fmtLong(date)} has already passed (today is ${fmtLong(CLINIC_TODAY)}).`;
    return null;
  })();
  const dayOk = !!doctorId && !!date && !dayProblem && doctorWorksOn(doctorId, date);
  const start = date && time ? joinStart(date, time) : "";
  const nextDay = doctorId ? nextWorkingDates(doctorId, date && date >= CLINIC_TODAY ? date : CLINIC_TODAY, 1, false)[0] : undefined;

  function submit() {
    if (!doctorId || !start) return;
    setError("");
    const r = appointment
      ? rescheduleAppointment(appointment.id, start, patientId)
      : bookAppointment(patientId, doctorId, start, reason.trim() || defaultReason[doctorId], patientId);
    if (!r.ok) {
      setError(r.error);
      setTime("");
      return;
    }
    onDone(
      appointment
        ? `Your appointment with ${doctorById(doctorId).name} was moved to ${fmtStartLong(start)}.`
        : `You are booked with ${doctorById(doctorId).name} on ${fmtStartLong(start)}.`,
    );
  }

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-label={rescheduling ? "Reschedule appointment" : "Book appointment"} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon teal">{rescheduling ? <CalendarClock size={22} /> : <CalendarCheck size={22} />}</div>
          <div>
            <h3>{rescheduling ? "Reschedule appointment" : "Book an appointment"}</h3>
            <p className="muted small">
              {rescheduling ? `Currently ${fmtStartLong(appointment!.start)}` : `Slots are 30 minutes. Clinic date: ${fmtLong(CLINIC_TODAY)}.`}
            </p>
          </div>
          <button className="icon-btn modal-x" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!rescheduling && (
          <fieldset className="step">
            <legend>1. Choose a doctor</legend>
            <div className="doc-pick">
              {DOCTORS.map((d) => (
                <button
                  type="button"
                  key={d.id}
                  className={`doc-card ${doctorId === d.id ? "selected" : ""}`}
                  onClick={() => {
                    setDoctorId(d.id);
                    setDate("");
                    setTime("");
                    setError("");
                  }}
                  aria-pressed={doctorId === d.id}
                >
                  <DoctorDot doctorId={d.id} />
                  <strong>{d.name}</strong>
                  <span>{d.speciality}</span>
                  <span className="muted">
                    {workingDaysLabel(d.id)} · {d.startTime}–{d.endTime}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {rescheduling && doc && (
          <div className="fixed-doc">
            <DoctorDot doctorId={doc.id} /> <strong>{doc.name}</strong> <span className="muted">· {doc.speciality}</span>
          </div>
        )}

        {doc && (
          <fieldset className="step">
            <legend>{rescheduling ? "1. Choose a new day" : "2. Choose a day"}</legend>
            <div className="date-chips">
              {dates.map((d) => (
                <button
                  type="button"
                  key={d}
                  className={`date-chip-btn ${date === d ? "selected" : ""}`}
                  onClick={() => {
                    setDate(d);
                    setTime("");
                    setError("");
                  }}
                  aria-pressed={date === d}
                >
                  {fmtShort(d)}
                  {d === CLINIC_TODAY && <small>Today</small>}
                </button>
              ))}
              <label className="date-other">
                <span>Other date</span>
                <input
                  type="date"
                  min={CLINIC_TODAY}
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setTime("");
                    setError("");
                  }}
                />
              </label>
            </div>
            {dayProblem && (
              <div className="alert alert-warn">
                <AlertTriangle size={16} /> {dayProblem}
                {nextDay && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setDate(nextDay);
                      setTime("");
                    }}
                  >
                    Use {fmtLong(nextDay)}
                  </button>
                )}
              </div>
            )}
          </fieldset>
        )}

        {doc && dayOk && (
          <fieldset className="step">
            <legend>{rescheduling ? "2. Choose a time" : "3. Choose a time"}</legend>
            <div className="time-grid">
              {times.map((t) => {
                const c = validateSlot(db.appointments, doc.id, date, t, appointment?.id);
                const current = appointment?.start === joinStart(date, t);
                const disabled = current || !c.ok;
                const label = current ? "Current" : !c.ok ? (c.code === "TAKEN" ? "Booked" : c.code === "PAST" ? "Past" : "—") : "";
                return (
                  <button
                    type="button"
                    key={t}
                    disabled={disabled}
                    className={`time-btn ${time === t ? "selected" : ""} ${disabled ? "off" : ""}`}
                    onClick={() => {
                      setTime(t);
                      setError("");
                    }}
                    aria-pressed={time === t}
                  >
                    <strong>{t}</strong>
                    {label && <small>{label}</small>}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {doc && !rescheduling && (
          <label className="field reason">
            <span>Reason for visit (optional)</span>
            <input value={reason} maxLength={80} onChange={(e) => setReason(e.target.value)} placeholder={defaultReason[doc.id]} />
          </label>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            {error} Please pick another slot.
          </div>
        )}

        {doc && start && (
          <div className="summary">
            {rescheduling && (
              <>
                <div className="struck">{fmtStartLong(appointment!.start)}</div>
                <ArrowRight size={16} />
              </>
            )}
            <div>
              <strong>{fmtStartLong(start)}</strong> with {doc.name}
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button className="btn btn-outline" onClick={onClose}>
            Close
          </button>
          <button className="btn btn-primary" disabled={!start} onClick={submit}>
            {rescheduling ? "Confirm new time" : "Confirm booking"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function CancelModal({
  patientId,
  appointment,
  onClose,
  onDone,
}: {
  patientId: string;
  appointment: Appointment;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  useEscape(onClose);
  const [error, setError] = useState("");
  const doc = doctorById(appointment.doctorId);
  const { date, time } = splitStart(appointment.start);

  function go() {
    const r = cancelAppointment(appointment.id, patientId);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onDone(`Your appointment with ${doc.name} on ${fmtLong(date)} at ${time} was cancelled.`);
  }

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Cancel appointment" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-icon">
          <CalendarX2 size={22} />
        </div>
        <h3>Cancel this appointment?</h3>
        <p>
          <strong>{doc.name}</strong> ({doc.speciality})<br />
          {fmtLong(date)} at {time}
        </p>
        <p className="muted small" style={{ marginTop: 8 }}>
          The slot becomes free again and the doctor is notified.
        </p>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button className="btn btn-outline" onClick={onClose}>
            Keep appointment
          </button>
          <button className="btn btn-danger solid" onClick={go}>
            Yes, cancel it
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
