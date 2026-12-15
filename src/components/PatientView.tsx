import { useState } from "react";
import { CalendarClock, MessageCircle, Stethoscope } from "lucide-react";
import { useClinic } from "../lib/clinic";
import { fmtIsoShort, fmtLong } from "../lib/dates";
import { useFeed } from "../lib/feed";
import type { User } from "../types";
import { ChatPanel, type ChatRequest } from "./ChatPanel";
import { MyAppointments } from "./MyAppointments";
import { Card, DoctorDot } from "./ui";

export function PatientView({ user }: { user: User }) {
  const { clinic } = useClinic();
  const { appointments } = useFeed();
  const [tab, setTab] = useState<"chat" | "appointments">("chat");
  const [request, setRequest] = useState<ChatRequest | null>(null);

  function ask(text: string, send: boolean) {
    setTab("chat");
    setRequest({ id: Date.now(), text, send });
  }

  const next = appointments.filter((a) => a.status === "BOOKED").sort((a, b) => (a.startAt < b.startAt ? -1 : 1))[0];

  return (
    <>
    <div className="welcome-band">
      <div>
        <h1>Welcome, {user.name.split(" ")[0]}</h1>
        <p>{fmtLong(clinic.clinicDate)}</p>
      </div>
      <div className="next-visit">
        <CalendarClock size={20} />
        <div>
          <span>Your next visit</span>
          {next ? (
            <strong>
              {next.timeLabel}, {fmtIsoShort(next.startAt)} · {next.doctorName}
            </strong>
          ) : (
            <strong>Nothing booked yet</strong>
          )}
        </div>
      </div>
    </div>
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
    </>
  );
}
