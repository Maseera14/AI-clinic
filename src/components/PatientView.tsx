import { useState } from "react";
import { CalendarClock, MessageCircle, Stethoscope } from "lucide-react";
import { DOCTORS } from "../data/seed";
import { availabilitySummary } from "../lib/schedule";
import { useDb } from "../lib/store";
import type { User } from "../types";
import { ChatPanel } from "./ChatPanel";
import { MyAppointments } from "./MyAppointments";
import { Card, DoctorDot } from "./ui";

export function PatientView({ user }: { user: User }) {
  useDb(); // re-render when a doctor changes their availability
  const [tab, setTab] = useState<"chat" | "appointments">("chat");

  return (
    <div className="patient-layout">
      <div className="tabs-mobile">
        <button className={tab === "chat" ? "active" : ""} onClick={() => setTab("chat")}>
          <MessageCircle size={16} /> Assistant
        </button>
        <button className={tab === "appointments" ? "active" : ""} onClick={() => setTab("appointments")}>
          <CalendarClock size={16} /> My appointments
        </button>
      </div>

      <div className={`col-chat ${tab === "chat" ? "" : "hide-mobile"}`}>
        <ChatPanel patientId={user.id} />
      </div>

      <div className={`col-side ${tab === "appointments" ? "" : "hide-mobile"}`}>
        <MyAppointments patientId={user.id} />
        <Card title="Our doctors" icon={<Stethoscope size={18} />}>
          <ul className="doctor-list">
            {DOCTORS.map((d) => (
              <li key={d.id}>
                <DoctorDot doctorId={d.id} />
                <div>
                  <strong>{d.name}</strong>
                  <span>{d.speciality}</span>
                  <span className="muted">
                    {availabilitySummary(d.id)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className="fineprint">30-minute slots. Closed on Saturday and Sunday.</p>
        </Card>
      </div>
    </div>
  );
}
