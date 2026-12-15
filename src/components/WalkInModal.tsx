import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Loader2, UserPlus, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useClinic } from "../lib/clinic";
import { fmtLong, isoDate } from "../lib/dates";
import type { Offer, WalkInResult } from "../types";

const NAME_RE = /^[A-Za-z][A-Za-z .'-]{1,59}$/;

/** Front-desk form: books a person who walked in, using only free times the API returns. */
export function WalkInModal({ onClose, onDone }: { onClose: () => void; onDone: (r: WalkInResult) => void }) {
  const { clinic } = useClinic();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [forChild, setForChild] = useState(false);
  const [doctorId, setDoctorId] = useState(clinic.doctors[0]?.id ?? "");
  const [slots, setSlots] = useState<Offer[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState("");
  const [picked, setPicked] = useState<Offer | null>(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; phone?: string; slot?: string }>({});
  const [alternatives, setAlternatives] = useState<Offer[]>([]);
  const [saving, setSaving] = useState(false);

  async function loadSlots(id: string) {
    setSlotsLoading(true);
    setSlotsError("");
    try {
      const r = await api.receptionSlots(id);
      setSlots(r.free);
    } catch (e) {
      setSlots([]);
      setSlotsError(e instanceof Error ? e.message : "Could not load free times.");
    } finally {
      setSlotsLoading(false);
    }
  }

  useEffect(() => {
    if (doctorId) void loadSlots(doctorId);
  }, [doctorId]);

  const days = useMemo(() => {
    const map = new Map<string, Offer[]>();
    for (const s of slots) {
      const d = isoDate(s.startAt);
      map.set(d, [...(map.get(d) ?? []), s]);
    }
    return [...map.entries()];
  }, [slots]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof fieldErrors = {};
    if (!NAME_RE.test(name.trim())) fe.name = "Use 2 to 60 letters (spaces, . ' - are fine).";
    const digits = phone.replace(/[\s-]/g, "");
    if (!/^\+?\d{7,15}$/.test(digits)) fe.phone = "Enter 7 to 15 digits, for example 03001234567.";
    if (!picked) fe.slot = "Choose one of the free times.";
    setFieldErrors(fe);
    setError("");
    if (Object.keys(fe).length || !picked) return;

    setSaving(true);
    try {
      const r = await api.walkIn({ name: name.trim(), phone: digits, doctorId: picked.doctorId, startAt: picked.startAt, forChild });
      onDone(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book the walk-in.");
      setAlternatives(err instanceof ApiError ? err.offers : []);
      setPicked(null);
      void loadSlots(doctorId); // the time may have just been taken
    } finally {
      setSaving(false);
    }
  }

  const doctor = clinic.doctors.find((d) => d.id === doctorId);

  return (
    <div className="modal-backdrop" onClick={() => !saving && onClose()}>
      <form className="modal wide" role="dialog" aria-modal="true" aria-labelledby="walkin-title" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close" disabled={saving}>
          <X size={18} />
        </button>
        <div className="modal-icon">
          <UserPlus size={22} />
        </div>
        <h3 id="walkin-title">Add walk-in patient</h3>
        <p className="muted">Books the visit straight away. A new patient record is created if the name is new.</p>

        <div className="form-grid">
          <label className="field">
            <span>Patient name</span>
            <input value={name} onChange={(e) => {
                setName(e.target.value);
                setFieldErrors((f) => ({ ...f, name: undefined }));
              }} placeholder="e.g. Sara Ali" autoComplete="off" autoFocus aria-invalid={!!fieldErrors.name} />
            {fieldErrors.name && <small className="field-error">{fieldErrors.name}</small>}
          </label>
          <label className="field">
            <span>Phone</span>
            <input value={phone} onChange={(e) => {
                setPhone(e.target.value);
                setFieldErrors((f) => ({ ...f, phone: undefined }));
              }} placeholder="03001234567" inputMode="tel" autoComplete="off" aria-invalid={!!fieldErrors.phone} />
            {fieldErrors.phone && <small className="field-error">{fieldErrors.phone}</small>}
          </label>
        </div>

        <label className="check">
          <input type="checkbox" checked={forChild} onChange={(e) => setForChild(e.target.checked)} />
          <span>This visit is for the patient's child</span>
        </label>

        <label className="field">
          <span>Doctor</span>
          <select
            value={doctorId}
            onChange={(e) => {
              setDoctorId(e.target.value);
              setPicked(null);
              setAlternatives([]);
            }}
          >
            {clinic.doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {d.speciality}
              </option>
            ))}
          </select>
          {doctor && (
            <small className="muted">
              {doctor.workingDays} · {doctor.hours}
            </small>
          )}
        </label>

        <div className="field">
          <span>Free times (next 7 days)</span>
          {slotsLoading ? (
            <div className="muted small">
              <Loader2 size={14} className="spin" /> Checking the schedule…
            </div>
          ) : slotsError ? (
            <div className="alert alert-error" role="alert">
              {slotsError}{" "}
              <button type="button" className="link-btn" onClick={() => void loadSlots(doctorId)}>
                Try again
              </button>
            </div>
          ) : days.length === 0 ? (
            <div className="muted small">No free times in the next 7 days for this doctor.</div>
          ) : (
            <div className="slot-days">
              {days.map(([d, list]) => (
                <div key={d} className="slot-day">
                  <div className="slot-day-title">{fmtLong(d)}</div>
                  <div className="slot-grid">
                    {list.map((s) => (
                      <button
                        key={s.startAt}
                        type="button"
                        className={`slot-btn ${picked?.startAt === s.startAt ? "selected" : ""}`}
                        onClick={() => {
                          setPicked(s);
                          setFieldErrors((f) => ({ ...f, slot: undefined }));
                        }}
                        aria-pressed={picked?.startAt === s.startAt}
                      >
                        <strong>{s.timeLabel}</strong>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {fieldErrors.slot && <small className="field-error">{fieldErrors.slot}</small>}
        </div>

        {picked && (
          <div className="walkin-pick" role="status">
            <CheckCircle2 size={16} /> {picked.fullLabel} with {picked.doctorName}
          </div>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertTriangle size={16} /> {error}
          </div>
        )}
        {alternatives.length > 0 && (
          <div className="field">
            <span>Nearest free times instead</span>
            <div className="slot-grid">
              {alternatives.map((o) => (
                <button
                  key={o.startAt + o.doctorId}
                  type="button"
                  className={`slot-btn ${picked?.startAt === o.startAt ? "selected" : ""}`}
                  onClick={() => {
                    setPicked(o);
                    setDoctorId(o.doctorId);
                    setError("");
                  }}
                >
                  <span>{o.shortLabel.replace(/\s\d{1,2}:\d{2}$/, "")}</span>
                  <strong>{o.timeLabel}</strong>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={16} className="spin" /> : <UserPlus size={16} />}
            {saving ? "Booking…" : "Book walk-in"}
          </button>
        </div>
      </form>
    </div>
  );
}
