import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarOff, CheckCircle2, Clock, Loader2, Lock, LockOpen, Save } from "lucide-react";
import { api } from "../lib/api";
import { useClinic } from "../lib/clinic";
import { fmtLong, isoDate, minutesToTime, timeToMinutes } from "../lib/dates";
import type { Availability, Offer } from "../types";
import { Card } from "./ui";

const WEEKDAYS = [
  { dayOfWeek: 1, day: "Monday" },
  { dayOfWeek: 2, day: "Tuesday" },
  { dayOfWeek: 3, day: "Wednesday" },
  { dayOfWeek: 4, day: "Thursday" },
  { dayOfWeek: 5, day: "Friday" },
];
// 08:00 to 20:00 on the half hour, which is what the server accepts
const TIMES = Array.from({ length: 25 }, (_, i) => minutesToTime(8 * 60 + i * 30));

interface Row {
  on: boolean;
  start: string;
  end: string;
}
type Rows = Record<number, Row>;

function rowsFrom(a: Availability): Rows {
  const rows: Rows = {};
  for (const w of WEEKDAYS) {
    const d = a.days.find((x) => x.dayOfWeek === w.dayOfWeek);
    rows[w.dayOfWeek] = d ? { on: true, start: d.start, end: d.end } : { on: false, start: "10:00", end: "13:00" };
  }
  return rows;
}

function groupByDay(list: Offer[]): [string, Offer[]][] {
  const map = new Map<string, Offer[]>();
  for (const o of list) {
    const d = isoDate(o.startAt);
    map.set(d, [...(map.get(d) ?? []), o]);
  }
  return [...map.entries()];
}

/** Doctor tools: edit the week's hours, and close or reopen single free slots. All data comes from the API. */
export function DoctorAvailability({ children }: { children: (cards: { hours: ReactNode; times: ReactNode }) => ReactNode }) {
  const { reload } = useClinic();
  const [data, setData] = useState<Availability | null>(null);
  const [rows, setRows] = useState<Rows>({});
  const [dirty, setDirty] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState<{ message: string; kept: string[] } | null>(null);
  const [slotBusy, setSlotBusy] = useState<string | null>(null);
  const [slotMsg, setSlotMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const a = await api.availability();
      setData(a);
      setRows((cur) => (dirty ? cur : rowsFrom(a)));
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load your availability.");
    }
  }, [dirty]);

  useEffect(() => {
    void load();
    // keep free and closed slots current when a patient books
    const t = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(t);
  }, [load]);

  const problems = useMemo(() => {
    const out: Record<number, string> = {};
    for (const w of WEEKDAYS) {
      const r = rows[w.dayOfWeek];
      if (r?.on && timeToMinutes(r.end) - timeToMinutes(r.start) < 60) out[w.dayOfWeek] = "Needs at least one hour.";
    }
    return out;
  }, [rows]);
  const workingDays = WEEKDAYS.filter((w) => rows[w.dayOfWeek]?.on).length;

  function patch(dow: number, p: Partial<Row>) {
    setRows((cur) => ({ ...cur, [dow]: { ...cur[dow], ...p } }));
    setDirty(true);
    setSaved(null);
    setSaveError("");
  }

  async function save() {
    if (workingDays === 0) {
      setSaveError("Choose at least one working day.");
      return;
    }
    if (Object.keys(problems).length) {
      setSaveError("Fix the days marked in red first.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const days = WEEKDAYS.filter((w) => rows[w.dayOfWeek].on).map((w) => ({ dayOfWeek: w.dayOfWeek, start: rows[w.dayOfWeek].start, end: rows[w.dayOfWeek].end }));
      const a = await api.saveAvailability(days);
      setData(a);
      setRows(rowsFrom(a));
      setDirty(false);
      setSaved({ message: a.message || "Availability saved.", kept: a.kept ?? [] });
      void reload(); // the clinic page and the booking assistant now use the new hours
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Could not save your hours.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(o: Offer, closed: boolean) {
    setSlotBusy(o.startAt);
    setSlotMsg(null);
    try {
      const a = await api.timeOff(o.startAt, closed);
      setData(a);
      setSlotMsg({ ok: true, text: `${o.fullLabel}: ${a.message ?? (closed ? "That time is now closed." : "That time is free again.")}` });
    } catch (e) {
      setSlotMsg({ ok: false, text: e instanceof Error ? e.message : "Could not change that time." });
      void load();
    } finally {
      setSlotBusy(null);
    }
  }

  if (!data) {
    return children({
      times: null,
      hours: (
      <Card title="My weekly hours" icon={<Clock size={18} />}>
        {loadError ? (
          <div className="alert alert-error" role="alert">
            {loadError}{" "}
            <button className="link-btn" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="empty">
            <Loader2 size={24} className="spin" />
            <p>Loading your hours…</p>
          </div>
        )}
      </Card>
      ),
    });
  }

  const freeDays = groupByDay(data.free);
  const closedDays = groupByDay(data.closed);

  const hours = (
      <Card title="My weekly hours" icon={<Clock size={18} />} className="hours-card">
        <p className="muted small hint">Tick the days you work and set the hours. Patients and the booking assistant only see times inside these hours. Saturday and Sunday stay closed.</p>
        <ul className="hours-editor">
          {WEEKDAYS.map((w) => {
            const r = rows[w.dayOfWeek] ?? { on: false, start: "10:00", end: "13:00" };
            const problem = problems[w.dayOfWeek];
            return (
              <li key={w.dayOfWeek} className={r.on ? "on" : "off"}>
                <label className="check day-check">
                  <input type="checkbox" checked={r.on} onChange={(e) => patch(w.dayOfWeek, { on: e.target.checked })} />
                  <span>{w.day}</span>
                </label>
                {r.on ? (
                  <div className="time-pair">
                    <select value={r.start} onChange={(e) => patch(w.dayOfWeek, { start: e.target.value })} aria-label={`${w.day} start time`}>
                      {TIMES.slice(0, -2).map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                    <span>to</span>
                    <select value={r.end} onChange={(e) => patch(w.dayOfWeek, { end: e.target.value })} aria-label={`${w.day} end time`}>
                      {TIMES.slice(2).map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <span className="muted small">Day off</span>
                )}
                {problem && <small className="field-error">{problem}</small>}
              </li>
            );
          })}
        </ul>

        {saveError && (
          <div className="alert alert-error" role="alert">
            {saveError}
          </div>
        )}
        {saved && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={16} /> {saved.message}
          </div>
        )}
        <button className="btn btn-primary btn-block" onClick={() => void save()} disabled={saving || !dirty}>
          {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
          {saving ? "Saving…" : dirty ? "Save hours" : "Hours are up to date"}
        </button>
      </Card>
  );

  const times = (
      <Card title="Close or reopen a time" icon={<CalendarOff size={18} />} className="slots-card">
        <p className="muted small hint">Close a free time when you can't take patients, for example a meeting. A time that already has a patient can't be closed.</p>
        {slotMsg && (
          <div className={`alert ${slotMsg.ok ? "alert-success" : "alert-error"}`} role={slotMsg.ok ? "status" : "alert"}>
            {slotMsg.text}
          </div>
        )}

        <h3 className="subhead">Free times</h3>
        {freeDays.length === 0 ? (
          <p className="muted small">No free times in the next 7 days.</p>
        ) : (
          freeDays.map(([d, list]) => (
            <div key={d} className="slot-day">
              <div className="slot-day-title">{fmtLong(d)}</div>
              <div className="slot-grid">
                {list.map((o) => (
                  <button key={o.startAt} className="slot-btn closeable" disabled={!!slotBusy} onClick={() => void toggle(o, true)} title={`Close ${o.fullLabel}`}>
                    {slotBusy === o.startAt ? <Loader2 size={13} className="spin" /> : <Lock size={13} />}
                    <strong>{o.timeLabel}</strong>
                  </button>
                ))}
              </div>
            </div>
          ))
        )}

        <h3 className="subhead">Closed by you</h3>
        {closedDays.length === 0 ? (
          <p className="muted small">Nothing closed.</p>
        ) : (
          closedDays.map(([d, list]) => (
            <div key={d} className="slot-day">
              <div className="slot-day-title">{fmtLong(d)}</div>
              <div className="slot-grid">
                {list.map((o) => (
                  <button key={o.startAt} className="slot-btn reopen" disabled={!!slotBusy} onClick={() => void toggle(o, false)} title={`Reopen ${o.fullLabel}`}>
                    {slotBusy === o.startAt ? <Loader2 size={13} className="spin" /> : <LockOpen size={13} />}
                    <strong>{o.timeLabel}</strong>
                  </button>
                ))}
              </div>
            </div>
          ))
        )}
      </Card>
  );

  return children({ hours, times });
}
