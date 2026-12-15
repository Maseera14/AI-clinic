import { useState, type FormEvent } from "react";
import { CalendarCheck, Clock, Loader2, MessageSquareText, ShieldCheck } from "lucide-react";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "../demoAccounts";
import { SHOW_DEMO_LOGINS } from "../config";
import { api, setToken } from "../lib/api";
import { useClinic } from "../lib/clinic";
import type { User } from "../types";
import { DoctorDot, Logo } from "./ui";

export function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const { clinic } = useClinic();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function attempt(e: string, p: string) {
    setBusy(true);
    setError("");
    try {
      const r = await api.login(e.trim().toLowerCase(), p);
      setToken(r.token);
      onLogin(r.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log in.");
      setBusy(false);
    }
  }

  function submit(ev: FormEvent) {
    ev.preventDefault();
    void attempt(email, password);
  }

  const groups = Array.from(new Set(DEMO_ACCOUNTS.map((a) => a.group)));

  return (
    <div className="login-page">
      <aside className="login-hero">
        <div className="login-hero-inner">
          <div className="hero-brand">
            <Logo size={44} />
            <div>
              <h1>{clinic.name}</h1>
              <p>{clinic.city}</p>
            </div>
          </div>
          <img className="hero-photo" src="/clinic-consultation.png" alt="A doctor going through an appointment schedule with a patient" />
          <h2 className="hero-title">See your doctor without the phone calls.</h2>
          <ul className="hero-points">
            <li>
              <MessageSquareText size={18} /> Write to us the way you would text a friend, in English or Roman Urdu.
            </li>
            <li>
              <ShieldCheck size={18} /> Nothing is booked, moved or cancelled until you say yes.
            </li>
            <li>
              <CalendarCheck size={18} /> Reception sees every change as it happens.
            </li>
            <li>
              <Clock size={18} /> {clinic.banner}
            </li>
          </ul>
          <div className="hero-doctors">
            {clinic.doctors.map((d) => (
              <div key={d.id} className="hero-doctor">
                <DoctorDot doctorId={d.id} />
                <div>
                  <strong>{d.name}</strong>
                  <span>
                    {d.speciality} · {d.workingDays} {d.hours}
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
          <p className="muted">Log in with your clinic account.</p>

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

          {SHOW_DEMO_LOGINS && (
            <div className="demo-accounts">
              <div className="demo-title">
                Demo accounts · password <code>{DEMO_PASSWORD}</code>
              </div>
              {groups.map((g) => (
                <div key={g} className="demo-group">
                  <span className="demo-label">{g}</span>
                  <div className="demo-buttons">
                    {DEMO_ACCOUNTS.filter((a) => a.group === g).map((a) => (
                      <button
                        key={a.email}
                        type="button"
                        className="demo-btn"
                        disabled={busy}
                        onClick={() => {
                          setEmail(a.email);
                          setPassword(DEMO_PASSWORD);
                          void attempt(a.email, DEMO_PASSWORD);
                        }}
                        title={a.email}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
