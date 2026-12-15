# AI Clinic Booking Assistant — ShifaCare Family Clinic, Islamabad

- **Team name:** _<add team name>_  
- **Team ID:** _<add team ID>_  
- **Members:** _<add 4 member names>_  
- **Live demo:** _<add Vercel production link>_  
- **Demo video (≤ 3 min):** _<add Google Drive link>_

## Stack

- **Frontend (this repo):** React 18 + TypeScript + Vite, plain CSS, `lucide-react` icons. Deployed on Vercel.
- **Backend and database:** the API is in the `backend` folder and is deployed on Railway. Clinic data stays in
  Supabase, not in this repo. Doctors, working hours, the clinic date, appointments, change history and chat
  conversations all come from the API at runtime.
- The chat assistant runs on the backend. The frontend streams its progress messages ("Checking Dr. Nadia's
  availability…") and shows the confirmation card it returns. Nothing changes until the patient presses Confirm.

The frontend is a pure API client: it reads the base URL from `VITE_API_URL` and talks to it with a JWT bearer token.

## Features

- Login / logout with the demo accounts (no sign-up, OTP or captcha). The session survives a page refresh.
- **Patient:** "Book by message" chat plus a **My appointments** panel that updates immediately.
  - Book, move or cancel from the chat, or with the **Book / Move / Cancel** buttons on the panel.
  - Live loading messages, a confirmation card with Confirm / Cancel, and clear error messages. If the backend
    can't be reached nothing is changed and a "Try again" button appears.
  - The backend handles relative days, double booking (the chat offers the nearest free slots), closed days,
    doctors who don't work that day, emergencies (1122), privacy requests and Roman Urdu.
  - The conversation is stored on the server, so it is still there after a refresh or on another device.
- **Notification bell** for every role. Notifications are built from the appointment change history the API returns.
  - Patients get reminders for appointments in the next 3 days and a note for every change.
  - Doctors and reception see when a patient books, moves or cancels. Staff also get a short on-screen alert.
- **Reception:** all appointments (list, day schedule per doctor, history), filters by doctor / date / status /
  patient, a change history for every appointment, a recent-changes feed and the **Reset demo data** button.
  - **Add walk-in:** enter name and phone, pick a doctor and one of the free times the server offers, and the visit
    is booked at once (marked Walk-in, phone shown). If the time was just taken, the server's nearest free times are offered.
- **Doctors:** day schedule, upcoming appointments, recent patient changes, a **weekly hours editor** (working days and
  start/end times; visits already booked outside the new hours stay booked) and buttons to **close or reopen** a single free time.
- Screens refresh from the API every few seconds and when the tab regains focus.

## Setup and run

```bash
npm install
cp .env.example .env.local     # then set VITE_API_URL
npm run dev                    # http://localhost:5173
npm run build                  # production build in dist/
```

Deploy on Vercel as a normal Vite project (build command `npm run build`, output `dist`) and add `VITE_API_URL`
under Project Settings → Environment Variables. Turn **off** Deployment Protection / Vercel Authentication so the
link opens for everyone.

## Environment variables

| Name | Required | Default | Meaning |
| --- | --- | --- | --- |
| `VITE_API_URL` | yes | — | Base URL of the deployed API, for example `https://shifacare-api-production.up.railway.app` |
| `VITE_POLL_MS` | no | `6000` | How often screens refresh from the API |
| `VITE_REMINDER_DAYS` | no | `3` | Patients get a reminder for appointments within this many days of the clinic date |
| `VITE_SHOW_DEMO_LOGINS` | no | `true` | Show the one-click demo account buttons on the login page |

`.env.development` and `.env.production` hold the public API address only. No API keys or secrets are used or stored.

## Demo logins (password for all: `Demo123!`)

| Email | Role |
| --- | --- |
| reception@shifacare.example | Reception (admin) |
| bilal@shifacare.example | Patient — Bilal Hassan |
| usama@shifacare.example | Patient — Usama Tariq |
| rabia@shifacare.example | Patient — Rabia Anwar |
| hira@shifacare.example | Patient — Hira Siddiqui |
| nadia@ / kashif@ / amna@shifacare.example | Doctors |

Press **Reset demo data** on the reception screen before testing: it deletes all appointments and chats on the
server and restores exactly the three seeded bookings.

## Known limitations

- The Railway service can take a few seconds to wake up after being idle. The app shows a "waking up" screen and
  retries automatically.
- Login can take a few seconds because the server checks the password carefully.
- Notifications are derived from API data, not pushed, so they arrive on the next refresh (a few seconds).
