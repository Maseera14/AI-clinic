import { Fragment, useEffect, useMemo, useState } from "react";
import {
  Activity,
  CalendarCheck,
  CalendarDays,
  CalendarX,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  LayoutList,
  RefreshCcw,
  RotateCcw,
  Repeat,
  Search,
  Table2,
  Trash2,
  UserPlus,
  Users,
  UsersRound,
  Plus,
  Wrench,
} from "lucide-react";
import { CLINIC_TODAY } from "../config";
import { DOCTORS, allPatients, doctorById, userById } from "../data/seed";
import { fmtShort, fmtStartShort, fmtTimeStamp, splitStart } from "../lib/dates";
import { resetDemoData, setSimulateAiFailure, useDb } from "../lib/store";
import { BookingModal, CancelModal, NewPatientModal } from "./AppointmentModals";
import type { Appointment, ChangeLogEntry } from "../types";
import { DaySchedule } from "./DaySchedule";
import { Card, DoctorDot, Empty, StatusBadge } from "./ui";

const byLabel = (by: string) => (by === "reception" ? "reception" : by === "doctor" ? "the doctor" : by === "system" ? "the system" : "the patient");
type Modal =
  | { type: "book"; patientId?: string }
  | { type: "move"; appt: Appointment }
  | { type: "cancel"; appt: Appointment }
  | { type: "patient" }
  | null;

export function describeChange(c: ChangeLogEntry): string {
  switch (c.action) {
    case "BOOKED":
      return `${c.walkIn ? "Walk-in booked" : "Booked"} for ${fmtStartShort(c.newStart!)} by ${byLabel(c.by)}`;
    case "RESCHEDULED":
      return `Rescheduled from ${fmtStartShort(c.oldStart!)} to ${fmtStartShort(c.newStart!)} by ${byLabel(c.by)}`;
    case "CANCELLED":
      return `Cancelled (was ${fmtStartShort(c.oldStart!)}) by ${byLabel(c.by)}`;
  }
}

export function ReceptionView() {
  const db = useDb();
  const [doctor, setDoctor] = useState("all");
  const [date, setDate] = useState("");
  const [status, setStatus] = useState<"all" | "BOOKED" | "CANCELLED">("all");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"table" | "day" | "patients" | "history">("table");
  const [modal, setModal] = useState<Modal>(null);
  const [notice, setNotice] = useState("");
  const [hDoctor, setHDoctor] = useState("all");
  const [hAction, setHAction] = useState("all");
  const [hQuery, setHQuery] = useState("");
  const [pQuery, setPQuery] = useState("");
  const [dayDate, setDayDate] = useState(CLINIC_TODAY);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return db.appointments
      .filter((a) => doctor === "all" || a.doctorId === doctor)
      .filter((a) => !date || splitStart(a.start).date === date)
      .filter((a) => status === "all" || a.status === status)
      .filter((a) => !q || (userById(a.patientId)?.name.toLowerCase().includes(q) ?? false))
      .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.id - b.id));
  }, [db.appointments, doctor, date, status, query]);

  const booked = db.appointments.filter((a) => a.status === "BOOKED");
  const stats = [
    { label: "Booked appointments", value: booked.length, icon: <CalendarCheck size={20} />, tone: "teal" },
    {
      label: "Today",
      value: booked.filter((a) => splitStart(a.start).date === CLINIC_TODAY).length,
      icon: <CalendarDays size={20} />,
      tone: "blue",
    },
    { label: "Cancelled", value: db.appointments.filter((a) => a.status === "CANCELLED").length, icon: <CalendarX size={20} />, tone: "rose" },
    { label: "Changes logged", value: db.changelog.length, icon: <Activity size={20} />, tone: "amber" },
  ];

  const patientRows = allPatients().filter((p) => {
    const q = pQuery.trim().toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || (p.phone ?? "").replace(/\s/g, "").includes(q.replace(/\s/g, ""));
  });
  const historyRows = [...db.changelog]
    .reverse()
    .filter((c) => hAction === "all" || c.action === hAction)
    .filter((c) => {
      const a = db.appointments.find((x) => x.id === c.appointmentId);
      if (hDoctor !== "all" && a?.doctorId !== hDoctor) return false;
      const q = hQuery.trim().toLowerCase();
      return !q || (a ? (userById(a.patientId)?.name.toLowerCase().includes(q) ?? false) : false);
    });

  const filtered = doctor !== "all" || !!date || status !== "all" || !!query;
  const recent = [...db.changelog].reverse().slice(0, 12);

  function historyOf(a: Appointment) {
    return db.changelog.filter((c) => c.appointmentId === a.id);
  }

  function doReset() {
    resetDemoData();
    setConfirmReset(false);
    setExpanded(null);
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 3500);
  }

  return (
    <div className="reception">
      <div className="page-head">
        <div>
          <h1>Reception dashboard</h1>
          <p className="muted">Every appointment and every change, updated live.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-outline" onClick={() => setModal({ type: "patient" })}>
            <UserPlus size={16} /> New patient
          </button>
          <button className="btn btn-primary" onClick={() => setModal({ type: "book" })}>
            <Plus size={16} /> New appointment
          </button>
          <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>
            <RefreshCcw size={16} /> Reset demo data
          </button>
        </div>
      </div>

      {notice && (
        <div className="alert alert-success" role="status">
          <CheckCircle2 size={16} /> {notice}
        </div>
      )}

      {resetDone && (
        <div className="alert alert-success" role="status">
          Demo data was reset: all appointments and chats were deleted and the original 3 bookings restored.
        </div>
      )}

      <div className="stats">
        {stats.map((s) => (
          <div key={s.label} className={`stat tone-${s.tone}`}>
            <div className="stat-icon">{s.icon}</div>
            <div>
              <div className="stat-value">{s.value}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="reception-grid">
        <Card
          className="appt-table-card"
          title="Appointments"
          icon={<Users size={18} />}
          actions={
            <div className="seg">
              <button className={view === "table" ? "active" : ""} onClick={() => setView("table")}>
                <Table2 size={15} /> List
              </button>
              <button className={view === "day" ? "active" : ""} onClick={() => setView("day")}>
                <LayoutList size={15} /> Day schedule
              </button>
              <button className={view === "patients" ? "active" : ""} onClick={() => setView("patients")}>
                <UsersRound size={15} /> Patients
              </button>
              <button className={view === "history" ? "active" : ""} onClick={() => setView("history")}>
                <History size={15} /> History
              </button>
            </div>
          }
        >
          {view === "table" ? (
            <>
              <div className="filters">
                <label className="field inline">
                  <span>Doctor</span>
                  <select value={doctor} onChange={(e) => setDoctor(e.target.value)}>
                    <option value="all">All doctors</option>
                    {DOCTORS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field inline">
                  <span>Date</span>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
                <label className="field inline">
                  <span>Status</span>
                  <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                    <option value="all">All</option>
                    <option value="BOOKED">Booked</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </label>
                <label className="field inline grow">
                  <span>Patient</span>
                  <div className="search">
                    <Search size={15} />
                    <input placeholder="Search by name" value={query} onChange={(e) => setQuery(e.target.value)} />
                  </div>
                </label>
                {filtered && (
                  <button
                    className="link-btn"
                    onClick={() => {
                      setDoctor("all");
                      setDate("");
                      setStatus("all");
                      setQuery("");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </div>

              {rows.length === 0 ? (
                <Empty icon={<CalendarX size={28} />}>No appointments match these filters.</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Patient</th>
                        <th>Doctor</th>
                        <th>Date</th>
                        <th>Time</th>
                        <th>Status</th>
                        <th>History</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((a) => {
                        const hist = historyOf(a);
                        const { date: d, time } = splitStart(a.start);
                        const open = expanded === a.id;
                        const moved = hist.some((h) => h.action === "RESCHEDULED");
                        return (
                          <Fragment key={a.id}>
                            <tr className={`${a.status === "CANCELLED" ? "row-cancelled" : ""} ${moved ? "row-changed" : ""}`}>
                              <td>
                                <strong>{userById(a.patientId)?.name}</strong>
                                {a.walkIn && <span className="walkin-pill">Walk-in</span>}
                                <div className="muted small">{a.reason}</div>
                              </td>
                              <td>
                                <span className="doc-cell">
                                  <DoctorDot doctorId={a.doctorId} />
                                  {doctorById(a.doctorId).name}
                                </span>
                              </td>
                              <td>{fmtShort(d)}</td>
                              <td>
                                <strong>{time}</strong>
                              </td>
                              <td>
                                <StatusBadge status={a.status} />
                              </td>
                              <td>
                                {hist.length > 0 ? (
                                  <button className="history-btn" onClick={() => setExpanded(open ? null : a.id)} aria-expanded={open}>
                                    <History size={14} />
                                    {hist[hist.length - 1].action === "RESCHEDULED"
                                      ? "Rescheduled"
                                      : hist[hist.length - 1].action === "CANCELLED"
                                        ? "Cancelled"
                                        : "New"}
                                    {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                  </button>
                                ) : (
                                  <span className="muted small">No changes</span>
                                )}
                              </td>
                              <td>
                                {a.status === "BOOKED" ? (
                                  <div className="appt-buttons">
                                    <button className="mini-btn" onClick={() => setModal({ type: "move", appt: a })} aria-label={`Move ${userById(a.patientId)?.name}'s appointment`}>
                                      <Repeat size={13} /> Move
                                    </button>
                                    <button className="mini-btn danger" onClick={() => setModal({ type: "cancel", appt: a })} aria-label={`Cancel ${userById(a.patientId)?.name}'s appointment`}>
                                      <Trash2 size={13} /> Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <span className="muted small">—</span>
                                )}
                              </td>
                            </tr>
                            {open && (
                              <tr className="history-row">
                                <td colSpan={7}>
                                  <ul className="history-list">
                                    {hist
                                      .slice()
                                      .reverse()
                                      .map((h) => (
                                        <li key={h.id}>
                                          <span className={`act act-${h.action.toLowerCase()}`}>{h.action.toLowerCase()}</span>
                                          {describeChange(h)}
                                          <span className="muted"> · {fmtTimeStamp(h.time)}</span>
                                        </li>
                                      ))}
                                  </ul>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : view === "day" ? (
            <DaySchedule date={dayDate} onDateChange={setDayDate} appointments={db.appointments} />
          ) : view === "patients" ? (
            <>
              <div className="filters">
                <label className="field inline grow">
                  <span>Find a patient</span>
                  <div className="search">
                    <Search size={15} />
                    <input placeholder="Name or phone" value={pQuery} onChange={(e) => setPQuery(e.target.value)} />
                  </div>
                </label>
                <button className="btn btn-primary" onClick={() => setModal({ type: "patient" })}>
                  <UserPlus size={16} /> New patient
                </button>
              </div>
              {patientRows.length === 0 ? (
                <Empty icon={<Users size={28} />}>No patients match.</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Patient</th>
                        <th>Phone</th>
                        <th>Login</th>
                        <th>Upcoming</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {patientRows.map((p) => {
                        const n = booked.filter((a) => a.patientId === p.id).length;
                        return (
                          <tr key={p.id}>
                            <td>
                              <strong>{p.name}</strong>
                              {p.createdByReception && <span className="walkin-pill new">Added by reception</span>}
                            </td>
                            <td>{p.phone ?? <span className="muted small">—</span>}</td>
                            <td>{p.email ? <span className="small">{p.email}</span> : <span className="muted small">No login</span>}</td>
                            <td>{n}</td>
                            <td>
                              <button className="mini-btn" onClick={() => setModal({ type: "book", patientId: p.id })}>
                                <Plus size={13} /> Book
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="filters">
                <label className="field inline">
                  <span>Doctor</span>
                  <select value={hDoctor} onChange={(e) => setHDoctor(e.target.value)}>
                    <option value="all">All doctors</option>
                    {DOCTORS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field inline">
                  <span>Change</span>
                  <select value={hAction} onChange={(e) => setHAction(e.target.value)}>
                    <option value="all">All changes</option>
                    <option value="BOOKED">Booked</option>
                    <option value="RESCHEDULED">Rescheduled</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </label>
                <label className="field inline grow">
                  <span>Patient</span>
                  <div className="search">
                    <Search size={15} />
                    <input placeholder="Search by name" value={hQuery} onChange={(e) => setHQuery(e.target.value)} />
                  </div>
                </label>
              </div>
              {historyRows.length === 0 ? (
                <Empty icon={<History size={28} />}>No changes match. Every booking, move and cancellation is recorded here.</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Change</th>
                        <th>Patient</th>
                        <th>Doctor</th>
                        <th>Details</th>
                        <th>By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyRows.map((c) => {
                        const appt = db.appointments.find((a) => a.id === c.appointmentId);
                        return (
                          <tr key={c.id}>
                            <td className="nowrap small">{fmtTimeStamp(c.time)}</td>
                            <td>
                              <span className={`act act-${c.action.toLowerCase()}`}>{c.action.toLowerCase()}</span>
                              {c.walkIn && <span className="walkin-pill">Walk-in</span>}
                            </td>
                            <td>
                              <strong>{appt ? userById(appt.patientId)?.name : "Unknown"}</strong>
                            </td>
                            <td>{appt ? doctorById(appt.doctorId).short : ""}</td>
                            <td className="small">{describeChange(c)}</td>
                            <td className="small capitalize">{c.by}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Card>

        <div className="reception-side">
          <Card title="Recent changes" icon={<History size={18} />}>
            {recent.length === 0 ? (
              <Empty icon={<Activity size={26} />}>No changes yet. They show up here the moment a patient books, moves or cancels.</Empty>
            ) : (
              <ul className="activity">
                {recent.map((c) => {
                  const appt = db.appointments.find((a) => a.id === c.appointmentId);
                  return (
                    <li key={c.id}>
                      <span className={`act act-${c.action.toLowerCase()}`}>{c.action.toLowerCase()}</span>
                      <div>
                        <strong>{appt ? userById(appt.patientId)?.name : "Unknown"}</strong>
                        <span className="muted"> · {appt ? doctorById(appt.doctorId).short : ""}</span>
                        <div className="small">{describeChange(c)}</div>
                        <div className="muted small">{fmtTimeStamp(c.time)}</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title="Demo tools" icon={<Wrench size={18} />}>
            <label className="toggle">
              <input
                type="checkbox"
                checked={db.simulateAiFailure}
                onChange={(e) => setSimulateAiFailure(e.target.checked)}
              />
              <span className="toggle-ui" />
              <span>
                Simulate AI service outage
                <small>Patients will see the “assistant isn’t responding” error.</small>
              </span>
            </label>
          </Card>
        </div>
      </div>

      {modal?.type === "patient" && (
        <NewPatientModal
          onClose={() => setModal(null)}
          onCreated={(p) => {
            setModal(null);
            setNotice(`${p.name} was added as a new patient.`);
          }}
        />
      )}
      {modal?.type === "book" && (
        <BookingModal
          actorId="reception"
          receptionMode
          patientId={modal.patientId}
          onClose={() => setModal(null)}
          onDone={(m) => {
            setModal(null);
            setNotice(m);
          }}
        />
      )}
      {modal?.type === "move" && (
        <BookingModal
          actorId="reception"
          receptionMode
          appointment={modal.appt}
          onClose={() => setModal(null)}
          onDone={(m) => {
            setModal(null);
            setNotice(m);
          }}
        />
      )}
      {modal?.type === "cancel" && (
        <CancelModal
          actorId="reception"
          appointment={modal.appt}
          onClose={() => setModal(null)}
          onDone={(m) => {
            setModal(null);
            setNotice(m);
          }}
        />
      )}

      {confirmReset && (
        <div className="modal-backdrop" onClick={() => setConfirmReset(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">
              <RotateCcw size={22} />
            </div>
            <h3>Reset demo data?</h3>
            <p>
              This deletes <strong>all appointments, chats, history, added patients and availability changes</strong> and restores the
              original 3 bookings (Bilal, Usama and Rabia). Hira will have none.
            </p>
            <div className="modal-actions">
              <button className="btn btn-outline" onClick={() => setConfirmReset(false)}>
                Keep current data
              </button>
              <button className="btn btn-danger" onClick={doReset}>
                Yes, reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
