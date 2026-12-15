import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BellRing, CalendarCheck, CalendarClock, CalendarX2, CheckCheck, Clock, Trash2, X } from "lucide-react";
import { useClinic } from "../lib/clinic";
import { fmtWhen } from "../lib/dates";
import { useFeed } from "../lib/feed";
import { buildNotices, loadMarks, saveMarks, type Notice, type NoticeKind } from "../lib/notices";
import type { User } from "../types";

const kindIcon: Record<NoticeKind, JSX.Element> = {
  BOOKED: <CalendarCheck size={18} />,
  RESCHEDULED: <CalendarClock size={18} />,
  CANCELLED: <CalendarX2 size={18} />,
  REMINDER: <Clock size={18} />,
};

export function NotificationBell({ user }: { user: User }) {
  const { appointments } = useFeed();
  const { clinic } = useClinic();
  const [open, setOpen] = useState(false);
  const [marks, setMarks] = useState(() => loadMarks(user.id));
  const [toast, setToast] = useState<Notice | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const seen = useRef<Set<string> | null>(null);

  const all = useMemo(() => buildNotices(user, appointments, clinic), [user, appointments, clinic]);
  const mine = useMemo(() => all.filter((n) => !marks.cleared.includes(n.id)), [all, marks.cleared]);
  const isRead = (id: string) => marks.read.includes(id);
  const unread = mine.filter((n) => !isRead(n.id)).length;

  function update(next: typeof marks) {
    setMarks(next);
    saveMarks(user.id, next);
  }

  // pop a toast when a new (non-reminder) notification arrives while the page is open
  useEffect(() => {
    if (seen.current === null) {
      if (appointments.length || all.length) seen.current = new Set(all.map((n) => n.id));
      return;
    }
    const fresh = all.filter((n) => !seen.current!.has(n.id));
    fresh.forEach((n) => seen.current!.add(n.id));
    const latest = fresh.find((n) => n.kind !== "REMINDER");
    // patients already see an on-screen confirmation for their own actions
    if (latest && user.role !== "PATIENT") setToast(latest);
  }, [all, appointments.length, user.role]);

  useEffect(() => {
    if (!toast) return;
    const id = toast.id;
    const t = window.setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const subtitle =
    user.role === "PATIENT"
      ? "Appointment reminders and confirmations"
      : user.role === "DOCTOR"
        ? "Patients booking, moving or cancelling"
        : "All booking changes";

  return (
    <div className="bell-wrap" ref={wrapRef}>
      <button
        className={`bell-btn ${unread ? "has-unread" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        aria-expanded={open}
        aria-haspopup="true"
      >
        {unread ? <BellRing size={20} /> : <Bell size={20} />}
        {unread > 0 && <span className="bell-badge">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <div>
              <strong>Notifications</strong>
              <div className="muted small">{subtitle}</div>
            </div>
            <div className="bell-actions">
              <button
                className="icon-btn"
                title="Mark all as read"
                onClick={() => update({ ...marks, read: Array.from(new Set([...marks.read, ...mine.map((n) => n.id)])) })}
                disabled={!unread}
              >
                <CheckCheck size={16} />
              </button>
              <button
                className="icon-btn"
                title="Clear all"
                onClick={() => update({ ...marks, cleared: Array.from(new Set([...marks.cleared, ...mine.map((n) => n.id)])) })}
                disabled={!mine.length}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
          {mine.length === 0 ? (
            <div className="bell-empty">
              <Bell size={26} />
              <p>You're all caught up.</p>
            </div>
          ) : (
            <ul className="bell-list">
              {mine.map((n) => (
                <li key={n.id}>
                  <button
                    className={`notif ${isRead(n.id) ? "" : "unread"} kind-${n.kind.toLowerCase()}`}
                    onClick={() => !isRead(n.id) && update({ ...marks, read: [...marks.read, n.id] })}
                  >
                    <span className="notif-icon">{kindIcon[n.kind]}</span>
                    <span className="notif-text">
                      <strong>{n.title}</strong>
                      <span>{n.body}</span>
                      <em>
                        {n.kind === "REMINDER" ? "Clinic time " : ""}
                        {fmtWhen(n.when)}
                      </em>
                    </span>
                    {!isRead(n.id) && <span className="notif-dot" aria-label="unread" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {toast &&
        createPortal(
          <div className={`toast kind-${toast.kind.toLowerCase()}`} role="status">
            <span className="notif-icon">{kindIcon[toast.kind]}</span>
            <div className="notif-text">
              <strong>{toast.title}</strong>
              <span>{toast.body}</span>
            </div>
            <button className="icon-btn" aria-label="Dismiss" onClick={() => setToast(null)}>
              <X size={16} />
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
