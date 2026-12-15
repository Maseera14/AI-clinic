import { useCallback, useEffect, useState } from "react";
import { Loader2, ServerCrash } from "lucide-react";
import { API_URL } from "./config";
import { api, getToken, setToken, setUnauthorizedHandler } from "./lib/api";
import { ClinicProvider } from "./lib/clinic";
import { FeedProvider } from "./lib/feed";
import type { Clinic, User } from "./types";
import { DoctorView } from "./components/DoctorView";
import { Header } from "./components/Header";
import { Login } from "./components/Login";
import { PatientView } from "./components/PatientView";
import { ReceptionView } from "./components/ReceptionView";
import { Logo } from "./components/ui";

function Splash({ children }: { children: React.ReactNode }) {
  return (
    <div className="splash">
      <Logo size={48} />
      {children}
    </div>
  );
}

export default function App() {
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [clinicError, setClinicError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(!!getToken());

  // clinic info (name, doctors, hours, today's date) always comes from the API; retry while the server wakes up
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const c = await api.clinic();
        if (!cancelled) {
          setClinic(c);
          setClinicError("");
        }
      } catch (e) {
        if (cancelled) return;
        setClinicError(e instanceof Error ? e.message : "Could not reach the server.");
        if (API_URL) timer = window.setTimeout(load, 4000);
        setAttempt((n) => n + 1);
      }
    };
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const userLogout = useCallback(() => {
    void api.logout().catch(() => undefined);
    logout();
  }, [logout]);

  // doctors can change their hours at any time, so the clinic info is re-read from the API now and then
  const reloadClinic = useCallback(async () => {
    try {
      setClinic(await api.clinic());
    } catch {
      /* keep showing the last known clinic info */
    }
  }, []);
  useEffect(() => {
    if (!user) return;
    const t = window.setInterval(() => void reloadClinic(), 20000);
    return () => window.clearInterval(t);
  }, [user, reloadClinic]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // restore a saved session
  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    api
      .me()
      .then((u) => !cancelled && setUser(u))
      .catch((e) => {
        if (cancelled) return;
        // only forget the session when the server rejected it, not when the network blipped
        if (e?.status === 401) setToken(null);
      })
      .finally(() => !cancelled && setRestoring(false));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!clinic) {
    return (
      <Splash>
        {API_URL ? (
          <>
            <Loader2 className="spin" size={22} />
            <p>Connecting to the clinic server…</p>
            {attempt > 1 && <p className="muted small">The server may be waking up. This can take a few seconds. {clinicError}</p>}
          </>
        ) : (
          <>
            <ServerCrash size={26} />
            <p>{clinicError || "This app needs the API address."}</p>
            <p className="muted small">Set VITE_API_URL (see .env.example) and rebuild.</p>
          </>
        )}
      </Splash>
    );
  }

  if (restoring) {
    return (
      <Splash>
        <Loader2 className="spin" size={22} />
        <p>Restoring your session…</p>
      </Splash>
    );
  }

  return (
    <ClinicProvider clinic={clinic} reload={reloadClinic}>
      {!user ? (
        <Login onLogin={setUser} />
      ) : (
        <FeedProvider key={user.id} user={user}>
          <div className={`app role-${user.role.toLowerCase()}`}>
            <Header user={user} onLogout={userLogout} />
            <main className="main">
              {user.role === "PATIENT" && <PatientView user={user} />}
              {user.role === "RECEPTION" && <ReceptionView />}
              {user.role === "DOCTOR" && <DoctorView user={user} />}
            </main>
          </div>
        </FeedProvider>
      )}
    </ClinicProvider>
  );
}
