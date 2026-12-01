// Bundled seed for the Stock Issue module's OFFLINE fallback (Expo web preview / no server).
// Compact mirror of backend/src/stock-seed.js. When EXPO_PUBLIC_STOCK_API is reachable the
// app uses the real mock server instead and this is never touched.
import { addDays } from "./stock-core";
import type { StockPmr, BatchCode, WipBatch, StockEntry, ValidationConfig } from "../../shared/stock-types";

export interface StockStore { pmrs: StockPmr[]; batchCodes: BatchCode[]; wipBatches: WipBatch[]; entries: StockEntry[]; config: ValidationConfig; admins: string[] }

export function buildSeed(today = new Date().toISOString().slice(0, 10)): StockStore {
  const ddmmyyyy = today.split("-").reverse().join("-");
  const dalItems = [
    { materialCode: "RM0012", materialName: "Black Urad Dal", uom: "KG" as const, pmrQty: 8 },
    { materialCode: "RM0031", materialName: "Rajma", uom: "KG" as const, pmrQty: 1.5 },
    { materialCode: "RM0104", materialName: "Butter (Amul)", uom: "KG" as const, pmrQty: 2 },
    { materialCode: "RM0220", materialName: "Fresh Cream", uom: "KG" as const, pmrQty: 1.2 },
    { materialCode: "RM0450", materialName: "Dal Makhni Masala", uom: "KG" as const, pmrQty: 0.6 },
  ];
  const paneerItems = [
    { materialCode: "RM0600", materialName: "Paneer Cubes", uom: "KG" as const, pmrQty: 10 },
    { materialCode: "RM0104", materialName: "Butter (Amul)", uom: "KG" as const, pmrQty: 1.5 },
    { materialCode: "RM0460", materialName: "Makhani Gravy Masala", uom: "KG" as const, pmrQty: 0.8 },
  ];
  const pmrsFor = (bomCode: string, bomName: string, items: typeof dalItems, batches: number, startSeq: number): StockPmr[] =>
    Array.from({ length: batches }, (_, k) => {
      const i = k + 1;
      return {
        pmrNo: `26-27/${startSeq + i}`,
        jobName: `${bomName} ${ddmmyyyy} ${batches}BATCH`,
        bomCode, bomName, batchNo: i, productionDate: today,
        items: items.map((it) => ({ ...it, issuedQty: 0 })),
      };
    });
  const pmrs = [
    ...pmrsFor("BOM000210", "DAL MAKHNI (1 KG)", dalItems, 4, 9720),
    ...pmrsFor("BOM000311", "PANEER BUTTER MASALA (1 KG)", paneerItems, 2, 9731),
  ];
  const batchCodes: BatchCode[] = [
    { materialCode: "RM0012", batchCode: "URAD-2411", receivedAt: addDays(today, -90), expiry: addDays(today, 120), availableQty: 50, uom: "KG" },
    { materialCode: "RM0012", batchCode: "URAD-2312", receivedAt: addDays(today, -10), expiry: addDays(today, 15), availableQty: 20, uom: "KG" },
    { materialCode: "RM0012", batchCode: "URAD-2210", receivedAt: addDays(today, -200), expiry: addDays(today, -3), availableQty: 12, uom: "KG" },
    { materialCode: "RM0031", batchCode: "RAJ-2402", receivedAt: addDays(today, -40), expiry: addDays(today, 90), availableQty: 25, uom: "KG" },
    { materialCode: "RM0031", batchCode: "RAJ-2401", receivedAt: addDays(today, -60), expiry: addDays(today, 1), availableQty: 10, uom: "KG" },
    { materialCode: "RM0104", batchCode: "BUT-A17", receivedAt: addDays(today, -20), expiry: addDays(today, 45), availableQty: 30, uom: "KG" },
    { materialCode: "RM0104", batchCode: "BUT-A09", receivedAt: addDays(today, -50), expiry: addDays(today, 0), availableQty: 8, uom: "KG" },
    { materialCode: "RM0220", batchCode: "CRM-551", receivedAt: addDays(today, -5), expiry: addDays(today, 10), availableQty: 18, uom: "KG" },
    { materialCode: "RM0450", batchCode: "DMM-77", receivedAt: addDays(today, -15), expiry: addDays(today, 200), availableQty: 15, uom: "KG" },
    { materialCode: "RM0600", batchCode: "PNR-901", receivedAt: addDays(today, -2), expiry: addDays(today, 7), availableQty: 60, uom: "KG" },
    { materialCode: "RM0600", batchCode: "PNR-880", receivedAt: addDays(today, -6), expiry: addDays(today, -1), availableQty: 20, uom: "KG" },
    { materialCode: "RM0460", batchCode: "MGM-33", receivedAt: addDays(today, -30), expiry: addDays(today, 150), availableQty: 12, uom: "KG" },
  ];
  const wipFor = (bomCode: string, bomName: string, batches: number, ideal: number, lot: string): WipBatch[] =>
    Array.from({ length: batches }, (_, k) => {
      const i = k + 1;
      return {
        jobName: `${bomName} ${ddmmyyyy} ${batches}BATCH`,
        bomCode, bomName, batchNo: i, batchCode: `${lot}-${String(i).padStart(2, "0")}`,
        productionDate: today, idealWipQty: ideal, punchedQty: 0, uom: "KG" as const,
      };
    });
  const wipBatches = [
    ...wipFor("BOM000210", "DAL MAKHNI (1 KG)", 4, 96, "WIP-DM"),
    ...wipFor("BOM000311", "PANEER BUTTER MASALA (1 KG)", 2, 80, "WIP-PBM"),
  ];
  const config: ValidationConfig = { masterOn: true, enforceFifo: true, blockNearExpiry: true, nearExpiryDays: 1 };
  const admins = ["admin", "supervisor"];
  return { pmrs, batchCodes, wipBatches, entries: [], config, admins };
}
