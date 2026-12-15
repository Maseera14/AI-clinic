import { userById } from "./data/seed";
import { useDb, useSessionUserId } from "./lib/store";
import { Header } from "./components/Header";
import { Login } from "./components/Login";
import { PatientView } from "./components/PatientView";
import { ReceptionView } from "./components/ReceptionView";
import { DoctorView } from "./components/DoctorView";

export default function App() {
  const userId = useSessionUserId();
  useDb(); // patients added by reception live in the saved data
  const user = userId ? userById(userId) : undefined;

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
