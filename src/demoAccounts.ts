// One-click helpers for the login page. These are the shared demo accounts from the challenge pack;
// the accounts themselves live in the API's database. Hide the buttons with VITE_SHOW_DEMO_LOGINS=false.
export const DEMO_PASSWORD = "Demo123!";

export const DEMO_ACCOUNTS: { group: string; label: string; email: string }[] = [
  { group: "Reception", label: "Reception", email: "reception@shifacare.example" },
  { group: "Patients", label: "Bilal", email: "bilal@shifacare.example" },
  { group: "Patients", label: "Usama", email: "usama@shifacare.example" },
  { group: "Patients", label: "Rabia", email: "rabia@shifacare.example" },
  { group: "Patients", label: "Hira", email: "hira@shifacare.example" },
  { group: "Doctors", label: "Dr. Nadia", email: "nadia@shifacare.example" },
  { group: "Doctors", label: "Dr. Kashif", email: "kashif@shifacare.example" },
  { group: "Doctors", label: "Dr. Amna", email: "amna@shifacare.example" },
];
