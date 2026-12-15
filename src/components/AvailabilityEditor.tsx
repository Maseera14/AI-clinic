import { useMemo, useState } from "react";
import { AlertTriangle, CalendarOff, CalendarPlus, CheckCircle2, Clock, Copy, RotateCcw, Save, Trash2 } from "lucide-react";
import { CLINIC_TODAY } from "../config";
import { userById } from "../data/seed";
import { fmtLong, fmtStartLong, minutesToTime } from "../lib/dates";
import { availabilitySummary, getWeek } from "../lib/schedule";
import { addDayOff, removeDayOff, saveAvailability, useDb } from "../lib/store";
import type { Appointment, DaySetting } from "../types";
import { Card, Empty } from "./ui";

const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const TIMES = Array.from({ length: 33 }, (_, i) => minutesToTime(6 * 60 + i * 30)); // 06:00 .. 22:00

export function AvailabilityEditor({ doctorId }: { doctorId: string }) {
  const db = useDb();
  const saved = db.availability[doctorId] ?? getWeek(doctorId);
  const [draft, setDraft] = useState<DaySetting[]>(() => saved.map((d) => ({ ...d })));
  const [error, setError] = useState("");
  const [conflicts, setConflicts] = useState<Appointment[]>([]);
  const [ok, setOk] = useState("");

  const [offDate, setOffDate] = useState("");
  const [offReason, setOffReason] = useState("");
  const [offError, setOffError] = useState("");
  const [offConflicts, setOffConflicts] = useState<Appointment[]>([]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const myOff = db.daysOff.filter((d) => d.doctorId === doctorId && d.date >= CLINIC_TODAY).sort((a, b) => (a.date < b.date ? -1 : 1));

  function patch(wd: number, change: Partial<DaySetting>) {
    setDraft((cur) => cur.map((d, i) => (i === wd ? { ...d, ...change } : d)));
    setOk("");
    setError("");
    setConflicts([]);
  }

  function copyToAll(wd: number) {
    const src = draft[wd];
    setDraft((cur) => cur.map((d) => (d.enabled ? { ...d, start: src.start, end: src.end } : d)));
    setOk("");
  }

  function save() {
    setError("");
    setConflicts([]);
    setOk("");
    const r = saveAvailability(doctorId, draft);
    if (!r.ok) {
      setError(r.error);
      setConflicts(r.conflicts ?? []);
      return;
    }
    setOk("Availability saved. Patients can only book the hours you set here, and reception has been told.");
  }

  function addOff() {
    setOffError("");
    setOffConflicts([]);
    const r = addDayOff(doctorId, offDate, offReason);
    if (!r.ok) {
      setOffError(r.error);
      setOffConflicts(r.conflicts ?? []);
      return;
    }
    setOffDate("");
    setOffReason("");
  }

  return (
    <div className="avail-grid">
      <Card title="Weekly availability" icon={<Clock size={18} />}>
        <p className="muted small avail-intro">
          Choose the days you see patients and your hours for each day. Slots are 30 minutes. Patients (and the assistant) can only book inside these hours.
        </p>
        <div className="avail-rows">
          {ORDER.map((wd) => {
            const d = draft[wd];
            return (
              <div key={wd} className={`avail-row ${d.enabled ? "" : "off"}`}>
                <label className="toggle avail-toggle">
                  <input type="checkbox" checked={d.enabled} onChange={(e) => patch(wd, { enabled: e.target.checked })} aria-label={`Work on ${NAMES[wd]}`} />
                  <span className="toggle-ui" />
                  <span>{NAMES[wd]}</span>
                </label>
                {d.enabled ? (
                  <div className="avail-times">
                    <select value={d.start} onChange={(e) => patch(wd, { start: e.target.value })} aria-label={`${NAMES[wd]} start`}>
                      {TIMES.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                    <span className="muted">to</span>
                    <select value={d.end} onChange={(e) => patch(wd, { end: e.target.value })} aria-label={`${NAMES[wd]} end`}>
                      {TIMES.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                    <button type="button" className="icon-btn" title="Use these hours on all working days" onClick={() => copyToAll(wd)} aria-label={`Copy ${NAMES[wd]} hours to all working days`}>
                      <Copy size={15} />
                    </button>
                  </div>
                ) : (
                  <span className="muted small">Not working</span>
                )}
              </div>
            );
          })}
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertTriangle size={16} /> {error}
          </div>
        )}
        {conflicts.length > 0 && <ConflictList list={conflicts} />}
        {ok && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={16} /> {ok}
          </div>
        )}

        <div className="avail-actions">
          <span className="muted small">Now: {availabilitySummary(doctorId)}</span>
          <div className="avail-btns">
            <button
              className="btn btn-outline"
              disabled={!dirty}
              onClick={() => {
                setDraft(saved.map((d) => ({ ...d })));
                setError("");
                setConflicts([]);
                setOk("");
              }}
            >
              <RotateCcw size={15} /> Undo changes
            </button>
            <button className="btn btn-primary" disabled={!dirty} onClick={save}>
              <Save size={15} /> Save availability
            </button>
          </div>
        </div>
      </Card>

      <Card title="Days off" icon={<CalendarOff size={18} />}>
        <p className="muted small avail-intro">Block a specific date (leave, conference, emergency). It disappears from patients' booking options.</p>
        <div className="off-form">
          <label className="field">
            <span>Date</span>
            <input type="date" min={CLINIC_TODAY} value={offDate} onChange={(e) => setOffDate(e.target.value)} />
          </label>
          <label className="field grow">
            <span>Reason (optional)</span>
            <input value={offReason} maxLength={60} onChange={(e) => setOffReason(e.target.value)} placeholder="e.g. Medical conference" />
          </label>
          <button className="btn btn-primary" disabled={!offDate} onClick={addOff}>
            <CalendarPlus size={15} /> Add day off
          </button>
        </div>
        {offError && (
          <div className="alert alert-error" role="alert">
            <AlertTriangle size={16} /> {offError}
          </div>
        )}
        {offConflicts.length > 0 && <ConflictList list={offConflicts} />}
        {myOff.length === 0 ? (
          <Empty icon={<CalendarOff size={26} />}>No days off scheduled.</Empty>
        ) : (
          <ul className="off-list">
            {myOff.map((d) => (
              <li key={d.id}>
                <div>
                  <strong>{fmtLong(d.date)}</strong>
                  {d.reason && <div className="muted small">{d.reason}</div>}
                </div>
                <button className="mini-btn danger" onClick={() => removeDayOff(d.id)} aria-label={`Remove day off on ${fmtLong(d.date)}`}>
                  <Trash2 size={13} /> Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function ConflictList({ list }: { list: Appointment[] }) {
  return (
    <div className="conflict-box">
      <strong>These bookings are affected:</strong>
      <ul>
        {list
          .slice()
          .sort((a, b) => (a.start < b.start ? -1 : 1))
          .map((a) => (
            <li key={a.id}>
              {userById(a.patientId)?.name ?? "Patient"} · {fmtStartLong(a.start)}
            </li>
          ))}
      </ul>
    </div>
  );
}
