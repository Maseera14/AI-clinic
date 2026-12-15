import { useState } from "react";
import { CalendarClock, MessageCircle, Stethoscope } from "lucide-react";
import { useClinic } from "../lib/clinic";
import type { User } from "../types";
import { ChatPanel, type ChatRequest } from "./ChatPanel";
import { MyAppointments } from "./MyAppointments";
import { Card, DoctorDot } from "./ui";

export function PatientView({ user }: { user: User }) {
  const { clinic } = useClinic();
  const [tab, setTab] = useState<"chat" | "appointments">("chat");
  const [request, setRequest] = useState<ChatRequest | null>(null);

  function ask(text: string, send: boolean) {
    setTab("chat");
    setRequest({ id: Date.now(), text, send });
  }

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
        <ChatPanel user={user} request={request} />
      </div>

      <div className={`col-side ${tab === "appointments" ? "" : "hide-mobile"}`}>
        <MyAppointments onAsk={ask} />
        <Card title="Our doctors" icon={<Stethoscope size={18} />}>
          <ul className="doctor-list">
            {clinic.doctors.map((d) => (
              <li key={d.id}>
                <DoctorDot doctorId={d.id} />
                <div>
                  <strong>{d.name}</strong>
                  <span>{d.speciality}</span>
                  <span className="muted">
                    {d.workingDays} · {d.hours}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className="fineprint">
            {clinic.slotMinutes}-minute slots. Closed on {clinic.closedDays.join(" and ")}.
          </p>
        </Card>
      </div>
    </div>
  );
}
