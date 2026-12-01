// API client for the Inventory → Stock Issue module.
//
// Talks to the local mock backend (backend/stock-server.js). If that server is not
// reachable (e.g. Expo web preview with nothing running), it transparently falls back
// to a bundled in-memory store so the whole flow is still demoable. Set the real base
// with EXPO_PUBLIC_STOCK_API (or app.json extra.stockApi) when wiring to live PACT.
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatChallanNo, addDays, DEFAULT_CONFIG } from "./stock-core";
import { buildSeed, StockStore } from "./stock-seed";
import type { StockPmr, BatchCode, WipBatch, StockEntry, ValidationConfig, ConfigResponse } from "../../shared/stock-types";

const STOCK_API: string =
  process.env.EXPO_PUBLIC_STOCK_API ||
  (Constants.expoConfig?.extra as { stockApi?: string } | undefined)?.stockApi ||
  "http://localhost:4100";

const today = () => new Date().toISOString().slice(0, 10);

// ---- offline fallback store (only built if the server is unreachable) ----
let offline: StockStore | null = null;
let offlineSeq = 5000;
const OFFLINE_CFG_KEY = "stock:config";
function store(): StockStore {
  if (!offline) {
    offline = buildSeed(today());
    // Restore any admin-saved config on this device.
    AsyncStorage.getItem(OFFLINE_CFG_KEY).then((v) => { if (v && offline) try { offline.config = JSON.parse(v); } catch {} }).catch(() => {});
  }
  return offline;
}
const isAdminOf = (s: StockStore, operator?: string) =>
  !!operator && s.admins.map((a) => a.toLowerCase()).includes(operator.trim().toLowerCase());

async function tryFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`${STOCK_API}${path}`, { ...init, signal: ctrl.signal, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface PostEntryInput {
  kind: "ISSUE" | "WIP";
  bomCode: string;
  batchNo: number;
  jobName: string;
  pmrNo?: string;
  date?: string;
  lines?: StockEntry["lines"];
  idealWipQty?: number;
  punchedQty?: number;
  createdBy?: string;
}

export const stockApi = {
  base: STOCK_API,

  getPmrs: async (): Promise<StockPmr[]> => {
    try {
      return (await tryFetch<{ items: StockPmr[] }>("/stock/pmrs")).items;
    } catch {
      const s = store();
      const done = new Set(s.entries.filter((e) => e.kind === "ISSUE").map((e) => `${e.bomCode}:${e.batchNo}`));
      return s.pmrs.filter((p) => !done.has(`${p.bomCode}:${p.batchNo}`));
    }
  },

  // All lots for a material with availableQty > 0 (receivedAt + expiry included).
  // The FIFO / near-expiry rules are applied in the UI from the live config.
  getBatchCodes: async (material: string): Promise<BatchCode[]> => {
    try {
      return (await tryFetch<{ items: BatchCode[] }>(`/stock/batch-codes?material=${encodeURIComponent(material)}`)).items;
    } catch {
      return store().batchCodes.filter((b) => b.materialCode === material && b.availableQty > 0);
    }
  },

  getConfig: async (operator?: string): Promise<ConfigResponse> => {
    try {
      return await tryFetch<ConfigResponse>(`/stock/config?operator=${encodeURIComponent(operator || "")}`);
    } catch {
      const s = store();
      const isAdmin = isAdminOf(s, operator);
      return { config: s.config || DEFAULT_CONFIG, isAdmin, admins: isAdmin ? s.admins : undefined };
    }
  },

  // Save config. Server (and the offline store) enforce admin — a non-admin is rejected.
  setConfig: async (operator: string, config: ValidationConfig): Promise<{ ok: boolean; config?: ValidationConfig; error?: string }> => {
    try {
      const r = await tryFetch<{ ok: boolean; config: ValidationConfig }>("/stock/config", { method: "POST", body: JSON.stringify({ operator, config }) });
      return { ok: true, config: r.config };
    } catch (e) {
      // A real server 403 (reachable, rejected) is NOT an offline case — surface it.
      if (String((e as Error).message).includes("403")) return { ok: false, error: "Not authorised to change validations." };
      const s = store();
      if (!isAdminOf(s, operator)) return { ok: false, error: "Not authorised to change validations." };
      s.config = { ...config };
      try { await AsyncStorage.setItem(OFFLINE_CFG_KEY, JSON.stringify(s.config)); } catch {}
      return { ok: true, config: s.config };
    }
  },

  getWipBatches: async (): Promise<WipBatch[]> => {
    try {
      return (await tryFetch<{ items: WipBatch[] }>("/stock/wip-batches")).items;
    } catch {
      const s = store();
      const done = new Set(s.entries.filter((e) => e.kind === "WIP").map((e) => `${e.bomCode}:${e.batchNo}`));
      return s.wipBatches.filter((w) => !done.has(`${w.bomCode}:${w.batchNo}`));
    }
  },

  post: async (input: PostEntryInput): Promise<{ challanNo: string; entry: StockEntry }> => {
    try {
      const r = await tryFetch<{ ok: boolean; challanNo: string; entry: StockEntry }>("/stock/post", { method: "POST", body: JSON.stringify(input) });
      return { challanNo: r.challanNo, entry: r.entry };
    } catch {
      const s = store();
      const challanNo = formatChallanNo(++offlineSeq, input.date || today());
      const entry: StockEntry = {
        id: `${Date.now()}-${offlineSeq}`,
        kind: input.kind, challanNo, date: input.date || today(),
        jobName: input.jobName, bomCode: input.bomCode, batchNo: input.batchNo,
        pmrNo: input.pmrNo, lines: input.lines || [], idealWipQty: input.idealWipQty,
        punchedQty: input.punchedQty, createdBy: input.createdBy || "unknown", createdAt: new Date().toISOString(),
      };
      s.entries = s.entries.filter((e) => !(e.kind === entry.kind && e.bomCode === entry.bomCode && e.batchNo === entry.batchNo));
      s.entries.push(entry);
      for (const l of entry.lines) {
        const lot = s.batchCodes.find((x) => x.batchCode === l.batchCode);
        if (lot) lot.availableQty = Math.max(0, +(lot.availableQty - l.qty).toFixed(3));
      }
      return { challanNo, entry };
    }
  },

  getReport: async (date: string): Promise<StockEntry[]> => {
    try {
      return (await tryFetch<{ items: StockEntry[] }>(`/stock/report?date=${date}`)).items;
    } catch {
      return store().entries.filter((e) => e.date === date);
    }
  },

  getReportDates: async (): Promise<string[]> => {
    try {
      return (await tryFetch<{ items: string[] }>("/stock/report-dates")).items;
    } catch {
      return [...new Set(store().entries.map((e) => e.date))].sort().reverse();
    }
  },
};

export { addDays };
