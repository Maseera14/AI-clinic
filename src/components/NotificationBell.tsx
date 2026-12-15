import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BellRing, CalendarCheck, CalendarClock, CalendarDays, CalendarX2, CheckCheck, Clock, Trash2, X } from "lucide-react";
import { CLINIC_TODAY } from "../config";
import { fmtShort, fmtTimeStamp } from "../lib/dates";
import {
  clearNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  syncReminders,
  useDb,
} from "../lib/store";
import type { AppNotification, NotificationKind, User } from "../types";

const kindIcon: Record<NotificationKind, JSX.Element> = {
  BOOKED: <CalendarCheck size={18} />,
  RESCHEDULED: <CalendarClock size={18} />,
  CANCELLED: <CalendarX2 size={18} />,
  REMINDER: <Clock size={18} />,
  AVAILABILITY: <CalendarDays size={18} />,
};

export function NotificationBell({ user }: { user: User }) {
  const db = useDb();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<AppNotification | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const seen = useRef<Set<number> | null>(null);

  const mine = useMemo(
    () => db.notifications.filter((n) => n.userId === user.id).sort((a, b) => b.ts - a.ts || b.id - a.id),
    [db.notifications, user.id],
  );
  const unread = mine.filter((n) => !n.read).length;

  // patients: keep appointment reminders in sync with their bookings
  useEffect(() => {
    if (user.role === "patient") syncReminders(user.id);
  }, [user.id, user.role, db.appointments]);

  // pop a toast when a new (non-reminder) notification arrives while the page is open
  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(mine.map((n) => n.id));
      return;
    }
    const fresh = mine.filter((n) => !seen.current!.has(n.id));
    fresh.forEach((n) => seen.current!.add(n.id));
    const latest = fresh.find((n) => n.kind !== "REMINDER");
    // patients already get an on-screen success message for their own actions
    if (latest && user.role !== "patient") setToast(latest);
  }, [mine, user.role]);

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
    user.role === "patient"
      ? "Appointment reminders and confirmations"
      : user.role === "doctor"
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
              <button className="icon-btn" title="Mark all as read" onClick={() => markAllNotificationsRead(user.id)} disabled={!unread}>
                <CheckCheck size={16} />
              </button>
              <button className="icon-btn" title="Clear all" onClick={() => clearNotifications(user.id)} disabled={!mine.length}>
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
                  <button className={`notif ${n.read ? "" : "unread"} kind-${n.kind.toLowerCase()}`} onClick={() => markNotificationRead(n.id)}>
                    <span className="notif-icon">{kindIcon[n.kind]}</span>
                    <span className="notif-text">
                      <strong>{n.title}</strong>
                      <span>{n.body}</span>
                      <em>
                        {n.kind === "REMINDER" ? "Clinic date " : ""}
                        {fmtShort(CLINIC_TODAY)}, {fmtTimeStamp(new Date(n.ts).toISOString())}
                      </em>
                    </span>
                    {!n.read && <span className="notif-dot" aria-label="unread" />}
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
