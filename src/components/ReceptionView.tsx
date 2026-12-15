import { Fragment, useMemo, useState } from "react";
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
  Loader2,
  RefreshCcw,
  RotateCcw,
  Search,
  Table2,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../lib/api";
import { useClinic } from "../lib/clinic";
import { fmtIsoShort, fmtShort, fmtWhen, isoDate } from "../lib/dates";
import { useFeed } from "../lib/feed";
import type { Appointment, HistoryEntry } from "../types";
import { DaySchedule } from "./DaySchedule";
import { WalkInModal } from "./WalkInModal";
import { Card, DoctorDot, Empty, StatusBadge } from "./ui";

/** One line describing a history entry, e.g. "Rescheduled from Thu 17 Dec, 11:00 to Fri 18 Dec, 11:00 · Rescheduled by patient". */
export function describeChange(h: HistoryEntry): string {
  const by = h.summary ? ` · ${h.summary}` : "";
  const from = h.oldStart ? fmtIsoShort(h.oldStart) : "—";
  const to = h.newStart ? fmtIsoShort(h.newStart) : "—";
  if (h.action === "BOOKED") return `Booked for ${to}${by}`;
  if (h.action === "RESCHEDULED") return `Rescheduled from ${from} to ${to}${by}`;
  return `Cancelled (was ${from})${by}`;
}

type Entry = { a: Appointment; h: HistoryEntry };

export function ReceptionView() {
  const { appointments, loading, error, setAppointments, refresh } = useFeed();
  const { clinic } = useClinic();
  const [doctor, setDoctor] = useState("all");
  const [date, setDate] = useState("");
  const [status, setStatus] = useState<"all" | "BOOKED" | "CANCELLED">("all");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"table" | "day" | "history">("table");
  const [dayDate, setDayDate] = useState(clinic.clinicDate);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetMsg, setResetMsg] = useState("");
  const [resetErr, setResetErr] = useState("");
  const [hDoctor, setHDoctor] = useState("all");
  const [hAction, setHAction] = useState("all");
  const [hQuery, setHQuery] = useState("");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return appointments
      .filter((a) => doctor === "all" || a.doctorId === doctor)
      .filter((a) => !date || isoDate(a.startAt) === date)
      .filter((a) => status === "all" || a.status === status)
      .filter((a) => !q || a.patientName.toLowerCase().includes(q))
      .sort((a, b) => (a.startAt < b.startAt ? -1 : a.startAt > b.startAt ? 1 : 0));
  }, [appointments, doctor, date, status, query]);

  const allEntries: Entry[] = useMemo(
    () =>
      appointments
        .flatMap((a) => a.history.map((h) => ({ a, h })))
        .sort((x, y) => (x.h.createdAt < y.h.createdAt ? 1 : x.h.createdAt > y.h.createdAt ? -1 : 0)),
    [appointments],
  );
  const historyRows = allEntries
    .filter(({ h }) => hAction === "all" || h.action === hAction)
    .filter(({ a }) => hDoctor === "all" || a.doctorId === hDoctor)
    .filter(({ a }) => !hQuery.trim() || a.patientName.toLowerCase().includes(hQuery.trim().toLowerCase()));
  const recent = allEntries.slice(0, 12);

  const booked = appointments.filter((a) => a.status === "BOOKED");
  const stats = [
    { label: "Booked appointments", value: booked.length, icon: <CalendarCheck size={20} />, tone: "teal" },
    { label: "Today", value: booked.filter((a) => isoDate(a.startAt) === clinic.clinicDate).length, icon: <CalendarDays size={20} />, tone: "blue" },
    { label: "Cancelled", value: appointments.filter((a) => a.status === "CANCELLED").length, icon: <CalendarX size={20} />, tone: "rose" },
    { label: "Changes logged", value: allEntries.length, icon: <Activity size={20} />, tone: "amber" },
  ];

  const filtered = doctor !== "all" || !!date || status !== "all" || !!query;

  async function doReset() {
    setResetting(true);
    setResetErr("");
    try {
      const r = await api.reset();
      setAppointments(r.appointments);
      setConfirmReset(false);
      setExpanded(null);
      setResetMsg(`${r.message || "Demo data reset."} All appointments and chats were deleted and the original bookings restored.`);
      window.setTimeout(() => setResetMsg(""), 4000);
    } catch (e) {
      setResetErr(e instanceof Error ? e.message : "Could not reset the demo data.");
    } finally {
      setResetting(false);
      void refresh();
    }
  }

  return (
    <div className="reception">
      <div className="page-head">
        <div>
          <h1>Reception dashboard</h1>
          <p className="muted">Every appointment and every change, updated live.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-light" onClick={() => setWalkInOpen(true)}>
            <UserPlus size={16} /> Add walk-in
          </button>
          <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>
            <RefreshCcw size={16} /> Reset demo data
          </button>
        </div>
      </div>

      {resetMsg && (
        <div className="alert alert-success" role="status">
          <CheckCircle2 size={16} /> {resetMsg}
        </div>
      )}
      {walkInOpen && (
        <WalkInModal
          onClose={() => setWalkInOpen(false)}
          onDone={(r) => {
            setAppointments(r.appointments);
            setWalkInOpen(false);
            setView("table");
            setExpanded(null);
            setResetMsg(r.message);
            window.setTimeout(() => setResetMsg(""), 6000);
          }}
        />
      )}
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="stats">
        {stats.map((s) => (
          <div key={s.label} className={`stat tone-${s.tone}`}>
            <div className="stat-icon">{s.icon}</div>
            <div>
              <div className="stat-value">{loading ? "–" : s.value}</div>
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
                    {clinic.doctors.map((d) => (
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

              {loading ? (
                <Empty icon={<Loader2 size={26} className="spin" />}>Loading appointments…</Empty>
              ) : rows.length === 0 ? (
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
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((a) => {
                        const open = expanded === a.id;
                        const moved = a.history.some((h) => h.action === "RESCHEDULED");
                        const last = a.history[a.history.length - 1];
                        return (
                          <Fragment key={a.id}>
                            <tr className={`${a.status === "CANCELLED" ? "row-cancelled" : ""} ${moved ? "row-changed" : ""}`}>
                              <td>
                                <strong>{a.patientLabel}</strong>
                                {a.walkIn && <span className="walkin-tag">Walk-in</span>}
                                {a.phone && <div className="muted small">{a.phone}</div>}
                                {a.reason && <div className="muted small">{a.reason}</div>}
                              </td>
                              <td>
                                <span className="doc-cell">
                                  <DoctorDot doctorId={a.doctorId} />
                                  {a.doctorName}
                                </span>
                              </td>
                              <td>{fmtShort(isoDate(a.startAt))}</td>
                              <td>
                                <strong>{a.timeLabel}</strong>
                              </td>
                              <td>
                                <StatusBadge status={a.status} />
                              </td>
                              <td>
                                {last ? (
                                  <button className="history-btn" onClick={() => setExpanded(open ? null : a.id)} aria-expanded={open}>
                                    <History size={14} />
                                    {last.action === "RESCHEDULED" ? "Rescheduled" : last.action === "CANCELLED" ? "Cancelled" : "New"}
                                    {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                  </button>
                                ) : (
                                  <span className="muted small">No changes</span>
                                )}
                              </td>
                            </tr>
                            {open && (
                              <tr className="history-row">
                                <td colSpan={6}>
                                  <ul className="history-list">
                                    {a.history
                                      .slice()
                                      .reverse()
                                      .map((h) => (
                                        <li key={h.id}>
                                          <span className={`act act-${h.action.toLowerCase()}`}>{h.action.toLowerCase()}</span>
                                          {describeChange(h)}
                                          <span className="muted"> · {fmtWhen(h.createdAt)}</span>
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
            <DaySchedule date={dayDate} onDateChange={setDayDate} appointments={appointments} />
          ) : (
            <>
              <div className="filters">
                <label className="field inline">
                  <span>Doctor</span>
                  <select value={hDoctor} onChange={(e) => setHDoctor(e.target.value)}>
                    <option value="all">All doctors</option>
                    {clinic.doctors.map((d) => (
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
                <Empty icon={<History size={28} />}>No changes yet. Every booking, move and cancellation is recorded here.</Empty>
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
                      </tr>
                    </thead>
                    <tbody>
                      {historyRows.map(({ a, h }) => (
                        <tr key={h.id}>
                          <td className="nowrap small">{fmtWhen(h.createdAt)}</td>
                          <td>
                            <span className={`act act-${h.action.toLowerCase()}`}>{h.action.toLowerCase()}</span>
                          </td>
                          <td>
                            <strong>{a.patientName}</strong>
                          </td>
                          <td>{a.doctorName}</td>
                          <td className="small">{describeChange(h)}</td>
                        </tr>
                      ))}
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
                {recent.map(({ a, h }) => (
                  <li key={h.id}>
                    <span className={`act act-${h.action.toLowerCase()}`}>{h.action.toLowerCase()}</span>
                    <div>
                      <strong>{a.patientName}</strong>
                      <span className="muted"> · {a.doctorName}</span>
                      <div className="small">{describeChange(h)}</div>
                      <div className="muted small">{fmtWhen(h.createdAt)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {confirmReset && (
        <div className="modal-backdrop" onClick={() => !resetting && setConfirmReset(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">
              <RotateCcw size={22} />
            </div>
            <h3>Reset demo data?</h3>
            <p>
              This deletes <strong>all appointments, chats and history</strong> on the server and restores the original seed bookings for everyone.
            </p>
            {resetErr && (
              <div className="alert alert-error" role="alert">
                {resetErr}
              </div>
            )}
            <div className="modal-actions">
              <button className="btn btn-outline" onClick={() => setConfirmReset(false)} disabled={resetting}>
                Keep current data
              </button>
              <button className="btn btn-danger" onClick={() => void doReset()} disabled={resetting}>
                {resetting ? <Loader2 size={16} className="spin" /> : null}
                {resetting ? "Resetting…" : "Yes, reset"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
