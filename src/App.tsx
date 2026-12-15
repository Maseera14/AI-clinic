import { USERS } from "./data/seed";
import { useSessionUserId } from "./lib/store";
import { Header } from "./components/Header";
import { Login } from "./components/Login";
import { PatientView } from "./components/PatientView";
import { ReceptionView } from "./components/ReceptionView";
import { DoctorView } from "./components/DoctorView";

export default function App() {
  const userId = useSessionUserId();
  const user = USERS.find((u) => u.id === userId);

  if (!user) return <Login />;

  return (
    <div className="app">
      <Header user={user} />
      <main className="main">
        {user.role === "patient" && <PatientView user={user} />}
        {user.role === "reception" && <ReceptionView />}
        {user.role === "doctor" && <DoctorView user={user} />}
      </main>
    </div>
  );
}
