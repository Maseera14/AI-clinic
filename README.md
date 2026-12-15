# AI Clinic Booking Assistant — ShifaCare Family Clinic, Islamabad

- **Team name:** _<add team name>_  
- **Team ID:** _<add team ID>_  
- **Members:** _<add 4 member names>_  
- **Live demo:** _<add Vercel production link>_  
- **Demo video (≤ 3 min):** _<add Google Drive link>_

## Stack

React 18 + TypeScript + Vite, plain CSS, `lucide-react` icons. **Frontend only**: there is no server. The
database (appointments, change history, chats, notifications) is kept in the browser's `localStorage`, and the
chat "AI" is a built-in rule-based language parser (English + Roman Urdu) in `src/lib/nlu.ts`.

The brief's key rule is respected: the parser only *understands* a message. Working hours, double-booking checks,
past-date checks and saving all happen in `src/lib/schedule.ts` and `src/lib/store.ts`, and nothing changes before
the patient presses Confirm.

## Features

- Login / logout with the demo accounts (no sign-up, OTP or captcha).
- **Patient:** chat assistant + "My appointments" panel (updates immediately), clinic date visible.
  - Book, move or cancel from the chat, **or** with the **Book / Move / Cancel** buttons on the panel.
  - Loading messages ("Checking Dr. Nadia's availability on Friday 18 December 2026…"), confirmation card with
    Confirm / Cancel, success and error messages (including an AI-service-outage message).
  - Handles: relative days (tomorrow / kal, day after tomorrow / parson, Friday, next Monday), double booking
    (offers nearest free slots), clinic closed, doctor not working that day, emergencies (call 1122),
    privacy attempts, medical-advice requests, and Roman Urdu.
  - Conversation is remembered, so "Yes", "11:30 is fine", "No, leave it" work as follow-ups.
- **Notification bell** for patients, doctors and reception:
  - Patients get appointment **reminders** (today / within 3 days) plus confirmations of every change.
  - Doctors (and reception) are notified when a patient books, reschedules or cancels.
- **Reception:** all appointments (table + day schedule per doctor), filters by doctor / date / status / patient,
  per-appointment **change history**, recent-changes feed, **Reset demo data** button.
- **Doctors** (bonus screen): own day schedule, upcoming appointments and recent patient changes.
- Business rules: 30-minute slots, Mon–Fri only, per-doctor days and hours, last slot starts 30 min before closing,
  no past slots, one booking per doctor per start time (re-checked against the saved data on every write).

## Setup and run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

Deploy on Vercel as a normal Vite project (build command `npm run build`, output `dist`). Turn **off**
Deployment Protection / Vercel Authentication so the link opens for everyone.

## Environment variables

Both are optional (see `.env.example`). They are the single place where the clinic's "today" is defined.

| Name | Default | Meaning |
| --- | --- | --- |
| `VITE_CLINIC_TODAY` | `2026-12-15` | Fixed clinic date (Tue 15 Dec 2026) |
| `VITE_CLINIC_NOW_TIME` | `09:00` | Clinic time of day (Asia/Karachi) |

No API keys or secrets are used.

## Demo logins (password for all: `Demo123!`)

| Email | Role |
| --- | --- |
| reception@shifacare.example | Reception (admin) |
| bilal@shifacare.example | Patient — Bilal Hassan |
| usama@shifacare.example | Patient — Usama Tariq |
| rabia@shifacare.example | Patient — Rabia Anwar |
| hira@shifacare.example | Patient — Hira Siddiqui |
| nadia@ / kashif@ / amna@shifacare.example | Doctors (bonus screen) |

Press **Reset demo data** on the reception screen before testing: it deletes all appointments, chats and
notifications and restores exactly the three seeded bookings.

## Known limitations

- Data lives in each browser's `localStorage`, so it is shared between tabs of the same browser but **not**
  between different devices. Moving to a real database would need a backend.
- The assistant is rule-based, not a large language model, so unusual phrasings may not be understood; it then
  suggests example requests instead of guessing.
