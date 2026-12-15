// Keeps the signed-in user's appointment list in sync with the API (polling + refresh on focus).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { POLL_MS } from "../config";
import type { Appointment, User } from "../types";
import { api } from "./api";

interface Feed {
  appointments: Appointment[];
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  /** Replace the list with fresher data the API already returned (e.g. in a chat reply). */
  setAppointments: (list: Appointment[]) => void;
}

const Ctx = createContext<Feed | null>(null);

export function FeedProvider({ user, children }: { user: User; children: ReactNode }) {
  const [appointments, setList] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const list = await api.appointmentsFor(user.role);
      if (!alive.current) return;
      setList(list);
      setError("");
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "Could not load appointments.");
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [user.role]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const t = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_MS);
    const onVisible = () => !document.hidden && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      alive.current = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refresh]);

  const value = useMemo<Feed>(
    () => ({ appointments, loading, error, refresh, setAppointments: setList }),
    [appointments, loading, error, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFeed(): Feed {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFeed must be used inside <FeedProvider>");
  return v;
}
