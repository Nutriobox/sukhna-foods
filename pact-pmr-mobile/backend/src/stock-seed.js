// Seed data for the Stock Issue mock backend. A factory keyed off `today` so the
// expiry / active-batch logic always has a realistic mix (some fresh, some expiring,
// one expired) no matter when the server is started.
const { addDays } = require("./stock-core");

function buildSeed(today = new Date().toISOString().slice(0, 10)) {
  const prodDate = today; // producing today

  // Material master used by the PMRs below. qty = per-batch requirement.
  const dalMakhniItems = [
    { materialCode: "RM0012", materialName: "Black Urad Dal", uom: "KG", pmrQty: 8 },
    { materialCode: "RM0031", materialName: "Rajma", uom: "KG", pmrQty: 1.5 },
    { materialCode: "RM0104", materialName: "Butter (Amul)", uom: "KG", pmrQty: 2 },
    { materialCode: "RM0220", materialName: "Fresh Cream", uom: "KG", pmrQty: 1.2 },
    { materialCode: "RM0450", materialName: "Dal Makhni Masala", uom: "KG", pmrQty: 0.6 },
  ];
  const paneerItems = [
    { materialCode: "RM0600", materialName: "Paneer Cubes", uom: "KG", pmrQty: 10 },
    { materialCode: "RM0104", materialName: "Butter (Amul)", uom: "KG", pmrQty: 1.5 },
    { materialCode: "RM0460", materialName: "Makhani Gravy Masala", uom: "KG", pmrQty: 0.8 },
  ];

  function pmrsFor(bomCode, bomName, items, batches, startSeq) {
    const out = [];
    for (let i = 1; i <= batches; i++) {
      out.push({
        pmrNo: `26-27/${startSeq + i}`,
        jobName: `${bomName} ${prodDate.split("-").reverse().join("-")} ${batches}BATCH`,
        bomCode,
        bomName,
        batchNo: i,
        productionDate: prodDate,
        items: items.map((it) => ({ ...it, issuedQty: 0 })),
      });
    }
    return out;
  }

  const pmrs = [
    ...pmrsFor("BOM000210", "DAL MAKHNI (1 KG)", dalMakhniItems, 4, 9720),
    ...pmrsFor("BOM000311", "PANEER BUTTER MASALA (1 KG)", paneerItems, 2, 9731),
  ];

  // Active batch codes (stock lots) per material. A mix of fresh / near-expiry / expired
  // so the "Expiry − 1 day" filter visibly drops some lots.
  const batchCodes = [
    // Black Urad Dal
    { materialCode: "RM0012", batchCode: "URAD-2411", expiry: addDays(today, 120), availableQty: 50, uom: "KG" },
    { materialCode: "RM0012", batchCode: "URAD-2312", expiry: addDays(today, 15), availableQty: 20, uom: "KG" },
    { materialCode: "RM0012", batchCode: "URAD-2210", expiry: addDays(today, -3), availableQty: 12, uom: "KG" }, // EXPIRED
    // Rajma
    { materialCode: "RM0031", batchCode: "RAJ-2402", expiry: addDays(today, 90), availableQty: 25, uom: "KG" },
    { materialCode: "RM0031", batchCode: "RAJ-2401", expiry: addDays(today, 1), availableQty: 10, uom: "KG" }, // active (expires tomorrow)
    // Butter
    { materialCode: "RM0104", batchCode: "BUT-A17", expiry: addDays(today, 45), availableQty: 30, uom: "KG" },
    { materialCode: "RM0104", batchCode: "BUT-A09", expiry: addDays(today, 0), availableQty: 8, uom: "KG" }, // INACTIVE (expires today, margin 1)
    // Fresh Cream
    { materialCode: "RM0220", batchCode: "CRM-551", expiry: addDays(today, 10), availableQty: 18, uom: "KG" },
    // Dal Makhni Masala
    { materialCode: "RM0450", batchCode: "DMM-77", expiry: addDays(today, 200), availableQty: 15, uom: "KG" },
    // Paneer
    { materialCode: "RM0600", batchCode: "PNR-901", expiry: addDays(today, 7), availableQty: 60, uom: "KG" },
    { materialCode: "RM0600", batchCode: "PNR-880", expiry: addDays(today, -1), availableQty: 20, uom: "KG" }, // EXPIRED
    // Makhani Gravy Masala
    { materialCode: "RM0460", batchCode: "MGM-33", expiry: addDays(today, 150), availableQty: 12, uom: "KG" },
  ];

  // WIP batches for the Job/Batch punch flow — ideal WIP output per batch.
  function wipFor(bomCode, bomName, batches, idealWip, uom, lot) {
    const out = [];
    for (let i = 1; i <= batches; i++) {
      out.push({
        jobName: `${bomName} ${prodDate.split("-").reverse().join("-")} ${batches}BATCH`,
        bomCode,
        bomName,
        batchNo: i,
        batchCode: `${lot}-${String(i).padStart(2, "0")}`,
        productionDate: prodDate,
        idealWipQty: idealWip,
        punchedQty: 0,
        uom,
      });
    }
    return out;
  }
  const wipBatches = [
    ...wipFor("BOM000210", "DAL MAKHNI (1 KG)", 4, 96, "KG", "WIP-DM"),
    ...wipFor("BOM000311", "PANEER BUTTER MASALA (1 KG)", 2, 80, "KG", "WIP-PBM"),
  ];

  return { pmrs, batchCodes, wipBatches, entries: [] };
}

module.exports = { buildSeed };
