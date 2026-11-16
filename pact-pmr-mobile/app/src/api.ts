import Constants from "expo-constants";
import type { Bom } from "./types";
import { transformBomIdeal } from "./bom";
import type { BuiltJob, BuiltPmr } from "./voucher";

// Live BOM feed = the PACT "Stage wise BOM" report synced to Supabase, served by the
// costing dashboard. Public, no secrets. Override with EXPO_PUBLIC_BOM_URL.
const BOM_URL: string =
  process.env.EXPO_PUBLIC_BOM_URL ||
  (Constants.expoConfig?.extra as { bomUrl?: string } | undefined)?.bomUrl ||
  "https://opsdashboard.sukhnafoods.com/api/costing/bom";

// The Job/PMR API routes live in the same Next.js app (Vercel) as /api/costing.
const PMR_API: string =
  process.env.EXPO_PUBLIC_PMR_API ||
  (Constants.expoConfig?.extra as { pmrApi?: string } | undefined)?.pmrApi ||
  "https://opsdashboard.sukhnafoods.com";

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  // Timeout so a dropped/blocked request surfaces as a clear error instead of hanging
  // forever (which on the device looked like "Submit does nothing").
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text().catch(() => "")) || res.statusText}`);
    return (await res.json()) as T;
  } catch (e) {
    const err = e as Error;
    if (err.name === "AbortError") throw new Error(`Timed out reaching ${url} — check the phone's internet.`);
    throw new Error(`${err.message || "Network error"} — ${url}`);
  } finally {
    clearTimeout(timer);
  }
}

export interface SubmitResult { ok: boolean; id: number; status: string; jobs: number; pmrs: number; deduped?: boolean }

export interface ProductionSubmission {
  id: number;
  production_date: string;
  group_name: string;
  status: "queued" | "processing" | "posted" | "partial" | "error";
  note?: string;
  created_at: string;
  payload?: { jobs?: { bomCode: string; bomName: string; docName: string; batches: number; isPack?: boolean }[]; pmrs?: { jobBomCode: string; batchNo: number; bomCode: string; bomName: string; lines: unknown[] }[] };
  result?: { jobs?: { bomCode: string; docName: string; jobNo: string | null }[]; pmrs?: { jobBomCode: string; batchNo: number; pmrNo: string | null }[] };
}

export const api = {
  bomUrl: BOM_URL,
  pmrApi: PMR_API,

  // Live PACT→Supabase BOM feed, transformed to Bom[].
  getBoms: async (): Promise<Bom[]> => {
    const res = await fetch(BOM_URL);
    if (!res.ok) throw new Error(`BOM feed ${res.status}`);
    const j = (await res.json()) as { ok?: boolean; data?: unknown[][] };
    if (!j || !Array.isArray(j.data)) throw new Error("BOM feed returned no data");
    return transformBomIdeal(j.data);
  },

  // Enqueue a production day (plan built in the app); the on-server PACT worker posts it.
  submit: (body: { productionDate: string; createdBy: string; jobs: BuiltJob[]; pmrs: BuiltPmr[]; dedupeKey: string }) =>
    req<SubmitResult>(`${PMR_API}/api/pmr-inbox`, { method: "POST", body: JSON.stringify(body) }),

  // Submitted dashboard: production submissions with their PACT numbers.
  // Plain GET (no JSON content-type) so the browser treats it as a simple request (no CORS preflight).
  getSubmitted: async (): Promise<ProductionSubmission[]> => {
    const res = await fetch(`${PMR_API}/api/pmr-status`);
    if (!res.ok) throw new Error(`pmr-status ${res.status}`);
    const j = (await res.json()) as { items?: ProductionSubmission[] };
    return j.items || [];
  },
};
