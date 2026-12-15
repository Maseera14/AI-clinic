import type { ReactNode } from "react";
import { useClinic } from "../lib/clinic";
import type { Appointment } from "../types";

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#0f766e" />
      <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#fff" />
    </svg>
  );
}

export function StatusBadge({ status }: { status: Appointment["status"] }) {
  return <span className={`badge badge-${status.toLowerCase()}`}>{status === "BOOKED" ? "Booked" : "Cancelled"}</span>;
}

export function DoctorDot({ doctorId }: { doctorId: string }) {
  const { colorOf } = useClinic();
  return <span className="dot" style={{ background: colorOf(doctorId) }} />;
}

export function Card({
  title,
  icon,
  actions,
  children,
  className = "",
}: {
  title?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <h2>
            {icon}
            {title}
          </h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <p>{children}</p>
    </div>
  );
}
