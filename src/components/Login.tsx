import { useState, type FormEvent } from "react";
import { CalendarCheck, Clock, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { CLINIC_CITY, CLINIC_NAME, CLINIC_TODAY } from "../config";
import { DOCTORS, USERS } from "../data/seed";
import { fmtMedium } from "../lib/dates";
import { workingDaysLabel } from "../lib/schedule";
import { login } from "../lib/store";
import { DoctorDot, Logo } from "./ui";

function shortName(u: (typeof USERS)[number]): string {
  if (u.role === "reception") return "Reception";
  const parts = u.name.split(" ");
  return u.role === "doctor" ? parts.slice(0, 2).join(" ") : parts[0];
}

export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function attempt(e: string, p: string) {
    setBusy(true);
    setError("");
    window.setTimeout(() => {
      const r = login(e, p);
      if (!r.ok) setError(r.error);
      setBusy(false);
    }, 350);
  }

  function submit(ev: FormEvent) {
    ev.preventDefault();
    attempt(email, password);
  }

  const groups: { label: string; users: typeof USERS }[] = [
    { label: "Reception", users: USERS.filter((u) => u.role === "reception") },
    { label: "Patients", users: USERS.filter((u) => u.role === "patient") },
    { label: "Doctors (bonus screen)", users: USERS.filter((u) => u.role === "doctor") },
  ];

  return (
    <div className="login-page">
      <aside className="login-hero">
        <div className="login-hero-inner">
          <div className="hero-brand">
            <Logo size={44} />
            <div>
              <h1>{CLINIC_NAME}</h1>
              <p>{CLINIC_CITY}</p>
            </div>
          </div>
          <h2 className="hero-title">Book, move or cancel appointments just by chatting.</h2>
          <ul className="hero-points">
            <li>
              <Sparkles size={18} /> Tell the assistant what you need in plain words, in English or Roman Urdu.
            </li>
            <li>
              <ShieldCheck size={18} /> You always confirm before anything changes.
            </li>
            <li>
              <CalendarCheck size={18} /> Reception sees every change instantly.
            </li>
            <li>
              <Clock size={18} /> Clinic date: {fmtMedium(CLINIC_TODAY)}
            </li>
          </ul>
          <div className="hero-doctors">
            {DOCTORS.map((d) => (
              <div key={d.id} className="hero-doctor">
                <DoctorDot doctorId={d.id} />
                <div>
                  <strong>{d.name}</strong>
                  <span>
                    {d.speciality} · {workingDaysLabel(d.id)} · {d.startTime}–{d.endTime}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>

      <section className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <h2>Welcome back</h2>
          <p className="muted">Log in with one of the demo accounts.</p>

          <label className="field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="username"
              placeholder="you@shifacare.example"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}
          <button className="btn btn-primary btn-block" disabled={busy} type="submit">
            {busy ? <Loader2 size={16} className="spin" /> : null}
            {busy ? "Logging in…" : "Log in"}
          </button>

          <div className="demo-accounts">
            <div className="demo-title">Demo accounts · password <code>Demo123!</code></div>
            {groups.map((g) => (
              <div key={g.label} className="demo-group">
                <span className="demo-label">{g.label}</span>
                <div className="demo-buttons">
                  {g.users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      className="demo-btn"
                      disabled={busy}
                      onClick={() => {
                        setEmail(u.email);
                        setPassword(u.password);
                        attempt(u.email, u.password);
                      }}
                      title={u.email}
                    >
                      {shortName(u)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </form>
      </section>
    </div>
  );
}
