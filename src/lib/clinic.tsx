import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Clinic, ClinicDoctor } from "../types";

// Colours are purely presentational: each doctor from the API gets the next colour in this list.
const PALETTE = ["#0f766e", "#7c3aed", "#db2777", "#d97706", "#2563eb", "#65a30d"];

interface ClinicCtx {
  clinic: Clinic;
  colorOf: (doctorId: string) => string;
  doctorByName: (name: string) => ClinicDoctor | undefined;
  /** re-reads the clinic info (hours change when a doctor edits their week) */
  reload: () => Promise<void>;
}

const Ctx = createContext<ClinicCtx | null>(null);

export function ClinicProvider({ clinic, reload, children }: { clinic: Clinic; reload: () => Promise<void>; children: ReactNode }) {
  const value = useMemo<ClinicCtx>(() => {
    const order = [...clinic.doctors].sort((a, b) => a.name.localeCompare(b.name));
    return {
      clinic,
      colorOf: (id) => PALETTE[Math.max(0, order.findIndex((d) => d.id === id)) % PALETTE.length],
      doctorByName: (name) => clinic.doctors.find((d) => d.name === name),
      reload,
    };
  }, [clinic, reload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useClinic(): ClinicCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useClinic must be used inside <ClinicProvider>");
  return v;
}
