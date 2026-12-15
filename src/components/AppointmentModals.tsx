import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowRight, CalendarCheck, CalendarClock, CalendarX2, Footprints, UserPlus, X } from "lucide-react";
import { CLINIC_TODAY } from "../config";
import { DOCTORS, allPatients, doctorById, userById } from "../data/seed";
import { fmtLong, fmtShort, fmtStartLong, joinStart, splitStart } from "../lib/dates";
import { availabilitySummary, doctorWorksOn, freeSlots, nextWorkingDates, slotTimes, validateSlot } from "../lib/schedule";
import { addPatient, bookAppointment, cancelAppointment, rescheduleAppointment, useDb } from "../lib/store";
import type { Appointment, User } from "../types";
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

// ---------- new patient (reception) ----------

export function NewPatientModal({ onClose, onCreated }: { onClose: () => void; onCreated: (p: User) => void }) {
  useEscape(onClose);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = addPatient({ name, phone, email }, "reception");
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onCreated(r.value);
  }

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" role="dialog" aria-modal="true" aria-label="Add new patient" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="modal-top">
          <div className="modal-icon teal">
            <UserPlus size={22} />
          </div>
          <div>
            <h3>Add a new patient</h3>
            <p className="muted small">Registers the patient so you can book them straight away.</p>
          </div>
          <button type="button" className="icon-btn modal-x" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <label className="field">
          <span>Full name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sana Malik" autoFocus maxLength={60} />
        </label>
        <label className="field">
          <span>Phone</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" inputMode="tel" maxLength={20} />
        </label>
        <label className="field">
          <span>Email (optional, gives the patient a login)</span>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" inputMode="email" maxLength={80} />
        </label>
        {email.trim() && <p className="muted small">Temporary password for this login: <strong>Demo123!</strong></p>}
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={name.trim().length < 2}>
            Add patient
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

// ---------- book / reschedule ----------

export function BookingModal({
  actorId,
  patientId,
  appointment,
  receptionMode,
  onClose,
  onDone,
}: {
  /** who is making the change (the patient themselves, or "reception") */
  actorId: string;
  /** fixed patient (patient portal). Omit in reception mode to show a patient picker */
  patientId?: string;
  /** when set, this appointment is being moved instead of a new one booked */
  appointment?: Appointment;
  /** reception: show the patient picker and the walk-in switch */
  receptionMode?: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const db = useDb();
  useEscape(onClose);

  const rescheduling = !!appointment;
  const [patient, setPatient] = useState(patientId ?? appointment?.patientId ?? "");
  const [addingPatient, setAddingPatient] = useState(false);
  const [walkIn, setWalkIn] = useState(false);
  const [doctorId, setDoctorId] = useState(appointment?.doctorId ?? "");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const patients = allPatients();
  const patientUser = patient ? userById(patient) : undefined;
  const pickPatient = !!receptionMode && !rescheduling;
  const doc = doctorId ? doctorById(doctorId) : undefined;
  const dates = useMemo(
    () => (doctorId ? (walkIn ? [CLINIC_TODAY] : nextWorkingDates(doctorId, CLINIC_TODAY, 10)) : []),
    // db.daysOff / availability change what "working dates" means
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doctorId, walkIn, db.availability, db.daysOff],
  );
  const times = doctorId && date ? slotTimes(doctorId, date) : [];

  // is the chosen day usable at all? (closed / doctor off / not working / past)
  const dayProblem = (() => {
    if (!doctorId || !date) return null;
    if (date < CLINIC_TODAY) return `${fmtLong(date)} has already passed (today is ${fmtLong(CLINIC_TODAY)}).`;
    const c = validateSlot(db.appointments, doctorId, date, times[0] ?? "09:00", undefined, patient || undefined);
    if (!c.ok && (c.code === "CLOSED_DAY" || c.code === "DOCTOR_OFF")) return c.message;
    return null;
  })();
  const dayOk = !!doctorId && !!date && !dayProblem && doctorWorksOn(doctorId, date);
  const start = date && time ? joinStart(date, time) : "";
  const nextDay = doctorId ? nextWorkingDates(doctorId, date && date >= CLINIC_TODAY ? date : CLINIC_TODAY, 1, false)[0] : undefined;

  function reset() {
    setDate("");
    setTime("");
    setError("");
  }

  function nextFree() {
    if (!doctorId || !patient) return;
    for (const d of nextWorkingDates(doctorId, CLINIC_TODAY, walkIn ? 1 : 14)) {
      const t = freeSlots(db.appointments, doctorId, d, appointment?.id, patient)[0];
      if (t) {
        setDate(d);
        setTime(t);
        setError("");
        return;
      }
    }
    setError(walkIn ? `${doctorById(doctorId).name} has no free slot left today.` : "No free slot in the next two weeks.");
  }

  function submit() {
    if (!doctorId || !start || !patient) return;
    setError("");
    const r = appointment
      ? rescheduleAppointment(appointment.id, start, actorId)
      : bookAppointment(patient, doctorId, start, reason.trim() || (walkIn ? "Walk-in visit" : defaultReason[doctorId]), actorId, { walkIn });
    if (!r.ok) {
      setError(r.error);
      setTime("");
      return;
    }
    const who = receptionMode ? `${patientUser?.name ?? "Patient"} is` : "You are";
    onDone(
      appointment
        ? `${receptionMode ? `${patientUser?.name}'s` : "Your"} appointment with ${doctorById(doctorId).name} was moved to ${fmtStartLong(start)}.`
        : `${who} booked with ${doctorById(doctorId).name} on ${fmtStartLong(start)}${walkIn ? " (walk-in)" : ""}.`,
    );
  }

  const step = (n: number) => (pickPatient ? n + 1 : n) - (rescheduling ? 1 : 0);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-label={rescheduling ? "Reschedule appointment" : "Book appointment"} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon teal">{rescheduling ? <CalendarClock size={22} /> : <CalendarCheck size={22} />}</div>
          <div>
            <h3>{rescheduling ? "Reschedule appointment" : receptionMode ? "New appointment" : "Book an appointment"}</h3>
            <p className="muted small">
              {rescheduling
                ? `${receptionMode && patientUser ? `${patientUser.name} · ` : ""}Currently ${fmtStartLong(appointment!.start)}`
                : `Slots are 30 minutes. Clinic date: ${fmtLong(CLINIC_TODAY)}.`}
            </p>
          </div>
          <button className="icon-btn modal-x" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {pickPatient && (
          <fieldset className="step">
            <legend>1. Who is the patient?</legend>
            <div className="patient-pick">
              <select
                value={patient}
                onChange={(e) => {
                  setPatient(e.target.value);
                  setTime("");
                  setError("");
                }}
                aria-label="Patient"
              >
                <option value="">Select a patient…</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.phone ? ` · ${p.phone}` : ""}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-outline" onClick={() => setAddingPatient(true)}>
                <UserPlus size={16} /> New patient
              </button>
            </div>
            <label className={`walkin-toggle ${walkIn ? "on" : ""}`}>
              <input
                type="checkbox"
                checked={walkIn}
                onChange={(e) => {
                  setWalkIn(e.target.checked);
                  setDate(e.target.checked ? CLINIC_TODAY : "");
                  setTime("");
                  setError("");
                }}
              />
              <Footprints size={16} />
              <span>
                <strong>Walk-in</strong> – patient is at the clinic now (today only)
              </span>
            </label>
          </fieldset>
        )}

        {!rescheduling && (
          <fieldset className="step">
            <legend>{step(1)}. Choose a doctor</legend>
            <div className="doc-pick">
              {DOCTORS.map((d) => (
                <button
                  type="button"
                  key={d.id}
                  className={`doc-card ${doctorId === d.id ? "selected" : ""}`}
                  onClick={() => {
                    setDoctorId(d.id);
                    setDate(walkIn ? CLINIC_TODAY : "");
                    setTime("");
                    setError("");
                  }}
                  aria-pressed={doctorId === d.id}
                >
                  <DoctorDot doctorId={d.id} />
                  <strong>{d.name}</strong>
                  <span>{d.speciality}</span>
                  <span className="muted">{availabilitySummary(d.id)}</span>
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
            <legend>
              {step(2)}. Choose a day
              {patient && (
                <button type="button" className="link-btn legend-btn" onClick={nextFree}>
                  Next free slot
                </button>
              )}
            </legend>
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
              {!walkIn && (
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
              )}
            </div>
            {dayProblem && (
              <div className="alert alert-warn">
                <AlertTriangle size={16} /> {dayProblem}
                {nextDay && !walkIn && (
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

        {doc && dayOk && !patient && (
          <div className="alert alert-warn">
            <AlertTriangle size={16} /> Select a patient first so I can check for clashes with their other appointments.
          </div>
        )}

        {doc && dayOk && patient && (
          <fieldset className="step">
            <legend>{step(3)}. Choose a time</legend>
            <div className="time-grid">
              {times.map((t) => {
                const c = validateSlot(db.appointments, doc.id, date, t, appointment?.id, patient);
                const current = appointment?.start === joinStart(date, t);
                const disabled = current || !c.ok;
                const label = current
                  ? "Current"
                  : !c.ok
                    ? c.code === "TAKEN"
                      ? "Booked"
                      : c.code === "PATIENT_CLASH"
                        ? "Clash"
                        : c.code === "PAST"
                          ? "Past"
                          : "—"
                    : "";
                return (
                  <button
                    type="button"
                    key={t}
                    disabled={disabled}
                    title={!c.ok ? c.message : undefined}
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
            <p className="muted small">"Clash" means the patient already has another appointment at that time.</p>
          </fieldset>
        )}

        {doc && !rescheduling && (
          <label className="field reason">
            <span>Reason for visit (optional)</span>
            <input value={reason} maxLength={80} onChange={(e) => setReason(e.target.value)} placeholder={walkIn ? "Walk-in visit" : defaultReason[doc.id]} />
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
              {receptionMode && patientUser ? ` for ${patientUser.name}` : ""}
              {walkIn ? " · walk-in" : ""}
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button className="btn btn-outline" onClick={onClose}>
            Close
          </button>
          <button className="btn btn-primary" disabled={!start || !patient} onClick={submit}>
            {rescheduling ? "Confirm new time" : "Confirm booking"}
          </button>
        </div>
      </div>
      {addingPatient && (
        <NewPatientModal
          onClose={() => setAddingPatient(false)}
          onCreated={(p) => {
            setPatient(p.id);
            setAddingPatient(false);
            reset();
          }}
        />
      )}
    </div>,
    document.body,
  );
}

// ---------- cancel ----------

export function CancelModal({
  actorId,
  appointment,
  onClose,
  onDone,
}: {
  actorId: string;
  appointment: Appointment;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  useEscape(onClose);
  const [error, setError] = useState("");
  const doc = doctorById(appointment.doctorId);
  const patient = userById(appointment.patientId);
  const own = actorId === appointment.patientId;
  const { date, time } = splitStart(appointment.start);

  function go() {
    const r = cancelAppointment(appointment.id, actorId);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onDone(`${own ? "Your" : `${patient?.name ?? "The"}'s`} appointment with ${doc.name} on ${fmtLong(date)} at ${time} was cancelled.`);
  }

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Cancel appointment" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-icon">
          <CalendarX2 size={22} />
        </div>
        <h3>Cancel this appointment?</h3>
        <p>
          {!own && patient && (
            <>
              <strong>{patient.name}</strong>
              <br />
            </>
          )}
          <strong>{doc.name}</strong> ({doc.speciality})<br />
          {fmtLong(date)} at {time}
        </p>
        <p className="muted small" style={{ marginTop: 8 }}>
          The slot becomes free again and {own ? "the doctor and reception are" : "everyone involved is"} notified.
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
