import { CalendarDays, LogOut } from "lucide-react";
import { useClinic } from "../lib/clinic";
import type { Role, User } from "../types";
import { NotificationBell } from "./NotificationBell";
import { Logo } from "./ui";

const roleLabel: Record<Role, string> = {
  PATIENT: "Patient",
  RECEPTION: "Admin",
  DOCTOR: "Doctor",
};

export function Header({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { clinic } = useClinic();
  return (
    <header className="header">
      <div className="header-brand">
        <Logo />
        <div>
          <div className="brand-name">{clinic.name}</div>
          <div className="brand-sub">{clinic.city}</div>
        </div>
      </div>
      <div className="header-right">
        <div className="date-chip" title="Clinic date (set by the server)">
          <CalendarDays size={16} />
          <span>{clinic.banner}</span>
        </div>
        <NotificationBell user={user} />
        <div className="user-chip">
          <div className="avatar">{user.name.replace("Dr. ", "").charAt(0)}</div>
          <div className="user-text">
            <span className="user-name">{user.name}</span>
            <span className="user-role">{roleLabel[user.role]}</span>
          </div>
        </div>
        <button className="btn btn-ghost" onClick={onLogout}>
          <LogOut size={16} />
          <span className="hide-sm">Log out</span>
        </button>
      </div>
    </header>
  );
}
