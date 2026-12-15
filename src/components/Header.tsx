import { CalendarDays, LogOut } from "lucide-react";
import { CLINIC_CITY, CLINIC_NAME, CLINIC_TODAY } from "../config";
import { fmtMedium } from "../lib/dates";
import { logout } from "../lib/store";
import type { User } from "../types";
import { NotificationBell } from "./NotificationBell";
import { Logo } from "./ui";

const roleLabel: Record<User["role"], string> = {
  patient: "Patient",
  reception: "Admin",
  doctor: "Doctor",
};

export function Header({ user }: { user: User }) {
  return (
    <header className="header">
      <div className="header-brand">
        <Logo />
        <div>
          <div className="brand-name">{CLINIC_NAME}</div>
          <div className="brand-sub">{CLINIC_CITY}</div>
        </div>
      </div>
      <div className="header-right">
        <div className="date-chip" title="Fixed demo date">
          <CalendarDays size={16} />
          <span>
            Clinic date: <strong>{fmtMedium(CLINIC_TODAY)}</strong>
          </span>
        </div>
        <NotificationBell user={user} />
        <div className="user-chip">
          <div className="avatar">{user.name.replace("Dr. ", "").charAt(0)}</div>
          <div className="user-text">
            <span className="user-name">{user.name}</span>
            <span className="user-role">{roleLabel[user.role]}</span>
          </div>
        </div>
        <button className="btn btn-ghost" onClick={logout}>
          <LogOut size={16} />
          <span className="hide-sm">Log out</span>
        </button>
      </div>
    </header>
  );
}
